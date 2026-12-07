import { db } from '../../../core/db';
import { applyCommittedBalance, WALLET_BALANCE_KEY, WALLET_START_BALANCE } from '../../../core/prefs';
import type { Message } from '../../../core/types';
import { payInfoOf, withPayStatus } from './pay';

/** Read the live balance and card under the same IndexedDB write lock. */
export async function settlePayment(action: {send: Message} | {claim: string}) {
  const database = await db();
  const tx = database.transaction(['messages', 'settings', 'conversations'], 'readwrite');
  const cards = tx.objectStore('messages');
  const wallet = tx.objectStore('settings');
  const sending = 'send' in action;
  const source = sending ? action.send : await cards.get(action.claim);
  if (!source || source.role !== (sending ? 'user' : 'assistant')) return null;
  const pay = payInfoOf(source);
  if (!pay || pay.status !== 'pending' || (sending && await cards.get(source.id))) return null;
  const conversation = await tx.objectStore('conversations').get(source.conversationId);
  if (!conversation) return null;
  const stored = (await wallet.get(WALLET_BALANCE_KEY))?.value ?? WALLET_START_BALANCE;
  if (typeof stored !== 'number' || !Number.isFinite(stored)) throw Error('钱包余额无法读取');
  const balance = Math.round((stored + (sending ? -pay.amount : pay.amount)) * 100) / 100;
  if (balance < 0) throw Error('余额不足');
  const card = sending ? source : {...source, extra: withPayStatus(source, 'received')!};
  const now = Date.now();
  const event: Message | undefined = !sending && pay.kind === 'redpacket' ? {
    id: `pay-receipt:${card.id}`, conversationId: card.conversationId, role: 'system',
    content: '你已领取红包', createdAt: new Date(now).toISOString(), extra: {receiptFor: card.id},
  } : undefined;
  await Promise.all([cards.put(card), wallet.put({key: WALLET_BALANCE_KEY, value: balance}),
    tx.objectStore('conversations').put({...conversation, updatedAt: now}), event && cards.add(event), tx.done]);
  applyCommittedBalance(balance);
  return {card, event, now};
}
