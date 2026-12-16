// Keep the original Keycloak form, its action, error messages and challenge handlers.
function layoutMobileLogin() {
  const params = new URLSearchParams(location.search);
  const form = document.querySelector('#kc-form-login');
  if (!form || document.querySelector('.tt-local-mode')) return;
  const home = 'https://ticktock.example.com';
  const tabId = params.get('tab_id') || new URL(form.action).searchParams.get('tab_id');
  const flowKey = 'tt.mobile-web.' + tabId;
  let mode;
  if (params.has('redirect_uri')) {
    if (params.get('client_id') === 'ticktock-web' &&
        params.get('redirect_uri') === home + '/api/v1/auth/uac/callback') {
      if (params.get('display') === 'touch') mode = 'touch';
      else if (location.hash === '#ticktock-local-mode') mode = 'link';
    }
    // Keep the same choice on the form returned after an unsuccessful sign-in.
    if (tabId) {
      try {
        if (mode) sessionStorage.setItem(flowKey, mode);
        else sessionStorage.removeItem(flowKey);
      } catch { /* The first page can still display its link with storage disabled. */ }
    }
  } else if (tabId && (!params.has('client_id') || params.get('client_id') === 'ticktock-web')) {
    try { mode = sessionStorage.getItem(flowKey); } catch { return; }
  }
  if (mode !== 'touch' && mode !== 'link') return;
  const card = form.closest('.card-pf') || form.parentElement;
  const zh = document.documentElement.lang.toLowerCase().startsWith('zh');
  const t = (cn, en) => zh ? cn : en;
  const local = link('/local-users', t('进入本地模式', 'Enter local mode'));
  local.className = 'tt-local-mode';
  card.append(local);
  // Keep the hosted form intact if the server did not opt into the full phone layout.
  if (mode === 'link') return;
  const account = form?.querySelector('#username');
  const password = form?.querySelector('#password');
  const submit = form?.querySelector('#kc-login');
  if (!account || !password || !submit) return;
  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function link(path, text) {
    const a = element('a', '', text);
    a.href = new URL(path, home).href;
    return a;
  }
  function check(label, input) {
    const control = element('label', '');
    control.append(input, document.createTextNode(label));
    return control;
  }
  card.classList.add('tt-phone-login');
  document.body.classList.add('tt-hosted-phone');
  const heading = card.querySelector('#kc-page-title');
  if (heading) {
    heading.parentElement.classList.add('tt-phone-brand');
    heading.before(element('span', 'tt-phone-logo'));
    heading.after(element('p', '', t('任务管理 & 专注计时器', 'Task manager & focus timer')));
  }
  for (const [input, css, hint] of [
    [account, 'tt-account', t('请输入邮箱或用户名', 'Enter email or username')],
    [password, 'tt-password', t('请输入密码', 'Enter password')],
  ]) {
    input.classList.add(css);
    input.placeholder = hint;
    input.closest('.form-group')?.classList.add('tt-phone-field');
  }
  password.parentElement.classList.add('tt-password-wrap');
  const recover = form.querySelector('a[href*="reset-credentials"]');
  const links = element('div', 'tt-phone-links');
  const registration = card.querySelector('#kc-registration');
  if (registration) links.append(registration);
  const info = card.querySelector('#kc-info');
  if (info && !info.textContent.trim() && !info.querySelector('a,button,input')) info.hidden = true;
  if (recover) links.append(recover);
  const consent = element('div', 'tt-consent');
  const accepted = document.createElement('input');
  accepted.type = 'checkbox';
  accepted.setAttribute('aria-label', t('同意隐私政策', 'Agree to the privacy policy'));
  accepted.checked = localStorage.getItem('tt.phone.consent') === '1';
  accepted.onchange = () => localStorage.setItem('tt.phone.consent', accepted.checked ? '1' : '0');
  consent.append(accepted, link('/privacy', t('隐私政策 / Privacy Policy', 'Privacy Policy')));
  links.append(consent);
  local.before(links);
  const choices = element('div', 'tt-phone-options');
  const remembered = document.createElement('input');
  remembered.type = 'checkbox';
  const saved = localStorage.getItem('tt.phone.account');
  remembered.checked = !!saved;
  if (!account.value && saved) account.value = saved;
  remembered.onchange = () => { if (!remembered.checked) localStorage.removeItem('tt.phone.account'); };
  choices.append(check(t('记住我', 'Remember me'), remembered));
  const automatic = form.querySelector('input[name=rememberMe]');
  if (automatic) {
    automatic.checked = localStorage.getItem('tt.phone.auto') !== 'off';
    automatic.onchange = () => localStorage.setItem('tt.phone.auto', automatic.checked ? 'on' : 'off');
    choices.append(check(t('自动登录', 'Auto login'), automatic));
  }
  const oldOptions = form.querySelector('#kc-form-options');
  if (oldOptions) oldOptions.hidden = true;
  const buttons = submit.closest('.form-group') || submit;
  buttons.before(choices);
  submit.classList.add('tt-phone-submit');
  form.addEventListener('submit', event => {
    if (!accepted.checked) {
      event.preventDefault();
      event.stopImmediatePropagation();
      accepted.setCustomValidity(t('请先勾选并同意隐私政策。', 'Please accept the privacy policy.'));
      accepted.reportValidity();
      accepted.setCustomValidity('');
      return;
    }
    if (remembered.checked) localStorage.setItem('tt.phone.account', account.value.trim());
  }, true);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', layoutMobileLogin);
else layoutMobileLogin();
