import { esc } from '../../../core/dom';
import { formatMoney, MAX_AMOUNT, parseAmount } from '../money';
import { NOTE_MAX, payKindLabel, type PayKind } from './pay';

/* ==========================================================================
   转账 / 红包的填写面板

   做什么：选类型、填金额、写备注，点确认就把这三样交回去。
   不做什么：不扣钱、不写库、不画卡片 —— 那些在 room.ts 里做。
   为什么这样切：这个文件只负责「问用户要三个值」，
   扣钱和落库要碰 prefs 和 db，混进来就没法单测也没法复用。

   弹层结构照 home/wallet-panel.ts，保持一套视觉。
   ========================================================================== */

/** 用户确认后要交回去的东西 */
export interface PayDraft {
  kind: PayKind;
  amount: number;
  note: string;
}

export interface PayPanelConfig {
  /** 打开时默认选中的类型 */
  kind: PayKind;
  /** 对方叫什么，写进标题和提示里 */
  peerName: string;
  /** 当前余额，用来提前拦住「钱不够」 */
  balance: number;
}

/** 两种类型的文案差异集中在这里，免得散在模板里 */
const KIND_TEXT: Record<PayKind, { action: string; placeholder: string }> = {
  transfer: { action: '转过去', placeholder: '0.00' },
  redpacket: { action: '塞进红包', placeholder: '0.00' },
};

/**
 * 打开面板。
 *
 * @returns 用户填好的草稿；取消 / 关闭返回 null
 */
export function openPayPanel(config: PayPanelConfig): Promise<PayDraft | null> {
  return new Promise((resolve) => {
    let kind: PayKind = config.kind;
    let closed = false;

    const root = document.createElement('div');
    root.className = 'chat-settings pay-panel';
    root.innerHTML = `
      <div class="chat-settings__mask" data-cancel></div>
      <div class="chat-settings__panel" role="dialog" aria-modal="true" aria-label="转账与红包">
        <div class="chat-settings__grip"></div>
        <header class="chat-settings__head">
          <h2 class="chat-settings__title" id="pp-title"></h2>
          <button class="chat-settings__close" type="button" data-cancel aria-label="关闭">✕</button>
        </header>
        <div class="chat-settings__body">
          <section class="cs-group">
            <div class="pay-seg" role="radiogroup" aria-label="类型">
              <button class="pay-seg__item" type="button" role="radio" data-kind="transfer">${esc(payKindLabel('transfer'))}</button>
              <button class="pay-seg__item" type="button" role="radio" data-kind="redpacket">${esc(payKindLabel('redpacket'))}</button>
            </div>
            <label class="field">
              <span class="field__label">金额</span>
              <input class="input" id="pp-amount" type="text" inputmode="decimal"
                     maxlength="9" spellcheck="false" autocomplete="off" placeholder="0.00">
              <span class="field__hint" id="pp-hint"></span>
            </label>
            <label class="field">
              <span class="field__label">备注</span>
              <input class="input" id="pp-note" type="text" maxlength="${NOTE_MAX}"
                     spellcheck="false" autocomplete="off" placeholder="说句话，可以不填">
              <span class="field__hint" id="pp-note-hint"></span>
            </label>
          </section>
        </div>
        <footer class="chat-settings__foot">
          <button class="btn btn--primary jelly" type="button" id="pp-confirm"></button>
        </footer>
      </div>`;

    const titleEl = root.querySelector<HTMLElement>('#pp-title');
    const amountInput = root.querySelector<HTMLInputElement>('#pp-amount');
    const noteInput = root.querySelector<HTMLInputElement>('#pp-note');
    const hint = root.querySelector<HTMLElement>('#pp-hint');
    const noteHint = root.querySelector<HTMLElement>('#pp-note-hint');
    const confirmBtn = root.querySelector<HTMLButtonElement>('#pp-confirm');

    const finish = (draft: PayDraft | null): void => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      root.classList.remove('is-open');
      window.setTimeout(() => {
        root.remove();
        resolve(draft);
      }, 200);
    };

    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') finish(null);
    };

    /** 把一句提示刷成红字 */
    const bad = (text: string): void => {
      if (!hint) return;
      hint.textContent = text;
      hint.className = 'field__hint is-bad';
    };

    /** 按当前类型刷一遍所有会变的字 */
    const paint = (): void => {
      if (titleEl) titleEl.textContent = `${payKindLabel(kind)}给${config.peerName}`;
      for (const button of root.querySelectorAll<HTMLButtonElement>('[data-kind]')) {
        button.setAttribute('aria-checked', button.dataset.kind === kind ? 'true' : 'false');
      }
      if (amountInput) amountInput.placeholder = KIND_TEXT[kind].placeholder;
      if (confirmBtn) {
        confirmBtn.textContent = KIND_TEXT[kind].action;
        confirmBtn.disabled = config.balance <= 0;
      }
      if (hint) {
        hint.className = 'field__hint';
        hint.textContent =
          config.balance > 0
            ? `余额 ${formatMoney(config.balance)} · 单笔最多 ${MAX_AMOUNT} 元`
            : '余额是 0，先去「我 → 钱包」充点';
      }
    };

    const paintNoteHint = (): void => {
      if (!noteHint) return;
      const left = NOTE_MAX - (noteInput?.value.length ?? 0);
      noteHint.textContent = `还能写 ${left} 字`;
      noteHint.className = 'field__hint';
    };

    const confirm = (): void => {
      if (!amountInput) return;
      const amount = parseAmount(amountInput.value);
      if (amount === null) {
        bad(`填个 0.01 到 ${MAX_AMOUNT} 之间的数字`);
        amountInput.focus();
        return;
      }
      if (amount > config.balance) {
        bad(`余额只有 ${formatMoney(config.balance)}，不够`);
        amountInput.focus();
        return;
      }
      finish({
        kind,
        amount,
        note: (noteInput?.value ?? '').trim().slice(0, NOTE_MAX),
      });
    };

    root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;

      if (target.closest('[data-cancel]')) {
        finish(null);
        return;
      }

      const segBtn = target.closest<HTMLElement>('[data-kind]');
      if (segBtn) {
        kind = segBtn.dataset.kind === 'redpacket' ? 'redpacket' : 'transfer';
        paint();
        return;
      }

      if (target.closest('#pp-confirm')) confirm();
    });

    noteInput?.addEventListener('input', paintNoteHint);
    /* 金额框里按回车直接确认：手机小键盘没有「下一步」，别逼用户去找按钮 */
    amountInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        confirm();
      }
    });

    paint();
    paintNoteHint();
    document.addEventListener('keydown', onKey);
    document.body.appendChild(root);
    requestAnimationFrame(() => root.classList.add('is-open'));
  });
}