import { api, state } from '../api.js';
import { toast } from '../ui.js';
import { go } from '../main.js';

export default async function login() {
  return { title: 'Вход', back: 'home', html: `
    <div class="card" style="text-align:center"><img src="/art/pet/cat.svg" alt="" width="84" height="84" style="border-radius:50%"><h2 style="margin-top:8px">Доктор Хвост</h2><p class="muted small">Войдите, чтобы записаться к врачу или открыть лабораторные</p></div>
    <form class="form card" data-login>
      <label class="field"><span>Почта</span><input type="email" name="email" required autocomplete="email" value=""></label>
      <label class="field"><span>Пароль</span><input type="password" name="password" required autocomplete="current-password"></label>
      <button class="btn block" type="submit">Войти</button>
    </form>
    <div class="card"><h3>Учебные входы</h3>
      <div class="btns"><button class="btn soft sm" data-demo="client@khvost.local|Client12345">Владелец питомца</button><button class="btn soft sm" data-demo="admin@khvost.local|Admin12345">Менеджер проекта</button></div>
      <p class="small muted">Менеджер проекта видит раздел «Лабы 1–15».</p></div>`,
  mount(el) {
    const form = el.querySelector('[data-login]');
    el.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => { const [e, p] = b.dataset.demo.split('|'); form.email.value = e; form.password.value = p; }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        state.user = (await api('/api/login', { method: 'POST', body: { email: form.email.value, password: form.password.value } })).user;
        toast(`Добро пожаловать, ${state.user.name.split(' ')[0]}!`);
        go('home');
      } catch (err) { toast(err.message, true); }
    });
  } };
}
