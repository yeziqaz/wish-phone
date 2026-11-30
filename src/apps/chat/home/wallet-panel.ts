import { esc } from '../../../core/dom';
import {
  changeWalletBalance,
  displayUserName,
  setWalletBalance,
  WALLET_START_BALANCE,
  walletBalanceValue,
} from '../../../core/prefs';
import { formatMoney, MAX_AMOUNT, parseAmount } from '../money';
import { line } from '../../../ui/icons';

/* ==========================================================================
   钱包

   做什么：看余额、充值、重置回体验金。
   为什么要有：转账和红包要真扣钱，扣了总得有个地方看见账。

   数据在 prefs.ts（settings 表的一个 key），这里只管显示和输入。
   弹层结构照 me-view.ts 的 promptText()，保持一套视觉。
   ========================================================================== */

/** 快捷充值档位。点一下就加，不用手打 */
const QUICK_AMOUNTS = [100, 500, 1000];

/**
 * 打开钱包面板。
 *
 * @returns 余额有没有变过 —— 变了的话调用方要重画「我」页
 */
export function openWalletPanel(): Promise<boolean> {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'chat-settings wallet-panel';
    root.innerHTML = `
      <div class="chat-settings__mask" data-cancel></div>
      <div class="chat-settings__panel" role="dialog" aria-modal="true" aria-label="钱包">
        <div class="chat-settings__grip"></div>
        <header class="chat-settings__head">
          <h2 class="chat-settings__title">钱包</h2>
          <button class="chat-settings__close" type="button" data-cancel aria-label="关闭">✕</button>
        </header>
        <div class="chat-settings__body">
          <section class="cs-group">
            <div class="wallet-balance">
              <span class="wallet-balance__label">${esc(displayUserName())} 的余额</span>
              <strong class="wallet-balance__value" id="wp-balance">${esc(formatMoney(walletBalanceValue()))}</strong>
              <span class="wallet-balance__hint">转账、发红包会真的从这里扣</span>
            </div>
          </section>

          <section class="cs-group">
            <h3 class="cs-group__title">充值</h3>
            <div class="wallet-quick" id="wp-quick">
              ${QUICK_AMOUNTS.map(
                (amount) => `
                <button class="wallet-quick__item jelly" type="button" data-amount="${amount}">
                  ${line('plus', 14)}<span>¥${amount}</span>
                </button>`,
              ).join('')}
            </div>
            <label class="field">
              <input class="input" id="wp-input" type="text" inputmode="decimal"
                     maxlength="9" spellcheck="false" placeholder="自己填个金额">
              <span class="field__hint" id="wp-hint">最多 ${MAX_AMOUNT} 元，两位小数</span>
            </label>
            <button class="btn btn--primary jelly" type="button" id="wp-recharge">充这么多</button>
          </section>

          <section class="cs-group">
            <button class="me-row" type="button" id="wp-reset">
              <span class="me-row__label">重置钱包</span>
              <span class="me-row__value">回到 ¥${WALLET_START_BALANCE}.00 体验金</span>
            </button>
            <p class="cs-group__note">重置会清掉当前余额，转账记录不删。</p>
          </section>
        </div>
        <footer class="chat-settings__foot">
          <button class="btn btn--primary jelly" type="button" data-cancel>好了</button>
        </footer>
      </div>`;

    const balanceEl = root.querySelector<HTMLElement>('#wp-balance');
    const input = root.querySelector<HTMLInputElement>('#wp-input');
    const hint = root.querySelector<HTMLElement>('#wp-hint');
    let changed = false;
    let closed = false;

    const paint = (): void => {
      if (balanceEl) balanceEl.textContent = formatMoney(walletBalanceValue());
    };

    const finish = (): void => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      root.classList.remove('is-open');
      window.setTimeout(() => {
        root.remove();
        resolve(changed);
      }, 200);
    };

    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') finish();
    };

    /** 充值：成功就把余额和输入框一起刷一遍 */
    const recharge = (amount: number): void => {
      if (!changeWalletBalance(amount)) {
        if (hint) {
          hint.textContent = '加太多了';
          hint.className = 'field__hint is-bad';
        }
        return;
      }
      changed = true;
      paint();
      if (input) input.value = '';
      if (hint) {
        hint.textContent = `已充入 ${formatMoney(amount)}`;
        hint.className = 'field__hint';
      }
    };

    root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;

      if (target.closest('[data-cancel]')) {
        finish();
        return;
      }

      const quick = target.closest<HTMLElement>('[data-amount]');
      if (quick) {
        const amount = Number(quick.dataset.amount);
        if (Number.isFinite(amount) && amount > 0) recharge(amount);
        return;
      }

      if (target.closest('#wp-recharge') && input) {
        const amount = parseAmount(input.value);
        if (amount === null) {
          if (hint) {
            hint.textContent = '填个 0.01 到 ' + MAX_AMOUNT + ' 之间的数字';
            hint.className = 'field__hint is-bad';
          }
          input.focus();
          return;
        }
        recharge(amount);
        return;
      }

      if (target.closest('#wp-reset')) {
        setWalletBalance(WALLET_START_BALANCE);
        changed = true;
        paint();
        if (hint) {
          hint.textContent = '已重置为体验金';
          hint.className = 'field__hint';
        }
      }
    });

    document.addEventListener('keydown', onKey);
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add('is-open'));
  });
}