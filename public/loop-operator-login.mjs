import { operatorRequest } from '/loop-operator-ui.mjs';

const form = document.querySelector('form');
const submit = form.querySelector('button');
const status = form.querySelector('[role="status"]');

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  const {username, password} = Object.fromEntries(new FormData(form));
  submit.disabled = true;
  status.textContent = '';
  try {
    const session = await operatorRequest('/api/loop-operator', 'POST', {username, key:password});
    if (!session.active) throw new Error('운영자 로그인을 완료하지 못했습니다.');
    form.reset();
    location.replace('/loop.html#banner-admin');
  } catch (error) {
    status.textContent = error.message;
    form.elements.password.focus();
    submit.disabled = false;
  }
});

submit.disabled = false;
