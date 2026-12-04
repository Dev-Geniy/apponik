/* Обучение карточками: подсвечивает элемент и объясняет, как им пользоваться. */
(function () {
  'use strict';
  const { local } = window.Store;
  let host = {};
  let index = 0, shade = null, card = null;

  const STEPS = [
    { title: 'Добро пожаловать в BlockoApp', text: 'За пару минут покажем, как превратить сайт в приложение для телефона и компьютера: от ссылки до готовых файлов. Листайте стрелками на клавиатуре или кнопкой «Далее».' },
    { el: '.start', title: 'Начните со ссылки', text: 'Вставьте адрес сайта, можно без https://, и нажмите «Начать». BlockoApp сам подставит название, цвет и иконку, а справа покажет, как сайт выглядит в приложении.' },
    { el: '#checks', fallback: '#btnInspect', title: 'Быстрая проверка сайта', text: 'Под ссылкой появятся отметки: есть ли HTTPS, открывается ли сайт, адаптирован ли он под телефон. Жёлтые отметки не мешают сборке, а подсказывают, что улучшить.' },
    { el: '#cardLook .two', prepare: 'cardLook', title: 'Название приложения', text: '«Название» видно в списке приложений и в заголовке окна на ПК. «Под иконкой» — короткая подпись на экране телефона, до 12 символов.' },
    { el: '#drop', prepare: 'cardLook', title: 'Иконка', text: 'Нажмите на квадрат или перетащите сюда картинку, лучше от 512 px. «С сайта» вернёт найденную иконку, «Буква» сделает иконку из первой буквы названия.' },
    { el: '.icon-edit .field', prepare: 'cardLook', title: 'Фон и отступ', text: 'Фон нужен логотипам с прозрачностью. Кружки рядом — цвета, найденные в вашей иконке. Ползунок «Отступ» уменьшает логотип, чтобы его не обрезали круглые маски Android.' },
    { el: '#cardLook .body > .two:last-child', prepare: 'cardLook', title: 'Цвета приложения', text: '«Цвет верхней строки» красит полосу со временем и батареей. «Фон заставки» виден, пока приложение загружается. Всё сразу видно в предпросмотре справа.' },
    { el: '#platforms', prepare: 'cardPlatforms', title: 'Для каких систем', text: 'Отметьте нужные: Android (APK для телефона и AAB для Google Play), Windows, Linux, macOS. iPhone пока в бете: файл без подписи ставится через AltStore или Sideloadly.' },
    { el: '#btnPwaCard', prepare: 'cardPlatforms', title: 'Веб-приложение', text: 'Если у вас есть доступ к файлам сайта, скачайте набор из трёх файлов. Сайт можно будет установить прямо из браузера, в том числе на iPhone через «На экран Домой».' },
    { el: '#cardBehavior', prepare: 'cardBehavior', title: 'Поведение', text: 'Обновление потягиванием, полоса загрузки, чужие ссылки в браузере, поворот экрана, доступ к камере, микрофону и геолокации, размер окна на ПК. Включайте разрешения, только если сайт ими пользуется.' },
    { el: '#cardTech', prepare: 'cardTech', title: 'Для магазинов и обновлений', text: 'Идентификатор — «паспорт» приложения в Google Play, после публикации его не меняют. Версия и номер сборки растут при каждом обновлении, BlockoApp делает это сам.' },
    { el: '.stage .switch', title: 'Предпросмотр', text: 'Переключайте: как сайт выглядит на телефоне, в окне программы на компьютере и как иконка смотрится на рабочем столе.' },
    { el: '#phone', prepare: 'phone', title: 'Телефон', text: 'Сверху цвет строки, при загрузке заставка с иконкой. Если сайт здесь пустой, он запрещает показывать себя внутри чужих страниц, а в приложении откроется нормально.' },
    { el: '#iconsView', prepare: 'icons', title: 'Иконки', text: 'Так иконка выглядит среди других на телефоне и в масках разных систем: круг Android, скруглённый квадрат iPhone, Windows и Linux. Если логотип обрезается, увеличьте отступ.' },
    { el: '#btnZip', prepare: 'phone', title: 'Проект архивом', text: 'Не хотите давать токен? Скачайте архив и загрузите его в новый репозиторий GitHub: сборка запустится сама. Ключ подписи Android придёт отдельным файлом, не выкладывайте его.' },
    { el: '#btnBuild', title: 'Собрать', text: 'Главная кнопка. В первый раз BlockoApp попросит токен GitHub и даст ссылку, где галочки уже стоят. Дальше он сам создаст репозиторий, ключ подписи и запустит сборку на серверах GitHub.' },
    { el: '#btnBuild', title: 'Что будет после нажатия', text: 'Окно покажет каждый шаг и ход сборки по системам. Обычно это 5–15 минут, окно можно закрыть. В конце появятся файлы для скачивания и QR-код, чтобы поставить APK на телефон.' },
    { el: '#tabApps', title: 'Мои приложения', text: 'Здесь все собранные приложения: файлы, QR-код, «Изменить» и «Обновить». Обновление поднимает версию, вы правите что нужно и выпускаете новую сборку.' },
    { el: '#btnTheme', title: 'Темы', text: 'Светлая, тёмная, киберпанк, синтвейв, матрица и другие, те же, что в MonoPen. Тема меняет только BlockoApp, на ваше приложение она не влияет.' },
    { el: '#btnMenu', title: 'Меню', text: 'Программа BlockoApp для ПК, токен GitHub, поддержка проекта, «Начать заново» и «Как это работает?», если захотите пройти обучение ещё раз.' },
    { title: 'Готово!', text: 'BlockoApp полностью бесплатный. Вставьте ссылку на свой сайт, и через несколько минут у вас будет приложение. Удачи!' },
  ];

  function target(step) {
    if (!step.el) return null;
    for (const sel of [step.el, step.fallback]) {
      const el = sel && document.querySelector(sel);
      if (el && el.getClientRects().length) return el;
    }
    return null;
  }

  function position() {
    if (!card) return;
    const el = target(STEPS[index]);
    const rect = el && el.getBoundingClientRect();
    const vw = innerWidth, vh = innerHeight, pad = 6;
    const visible = rect && rect.width > 0 && rect.height > 0;
    if (visible) {
      const top = Math.max(4, rect.top - pad), bottom = Math.min(vh - 4, rect.bottom + pad);
      Object.assign(shade.style, { left: rect.left - pad + 'px', top: top + 'px', width: rect.width + pad * 2 + 'px', height: Math.max(0, bottom - top) + 'px' });
    } else Object.assign(shade.style, { left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px' });
    const cw = card.offsetWidth, ch = card.offsetHeight;
    let left, top;
    if (!visible) { left = (vw - cw) / 2; top = (vh - ch) / 2; }
    else if (rect.right + cw + 18 < vw && rect.width < vw * 0.45) { left = rect.right + 14; top = rect.top + Math.min(rect.height, 200) / 2 - ch / 2; }
    else if (rect.bottom + ch + 18 < vh) { top = rect.bottom + 14; left = rect.left + rect.width / 2 - cw / 2; }
    else if (rect.top - ch - 18 > 0) { top = rect.top - ch - 14; left = rect.left + rect.width / 2 - cw / 2; }
    else if (rect.left - cw - 18 > 0) { left = rect.left - cw - 14; top = rect.top + rect.height / 2 - ch / 2; }
    else { left = (vw - cw) / 2; top = vh - ch - 16; }
    card.style.left = Math.max(12, Math.min(vw - cw - 12, left)) + 'px';
    card.style.top = Math.max(12, Math.min(vh - ch - 12, top)) + 'px';
  }

  function button(text, cls, onclick, id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.textContent = text;
    b.onclick = onclick;
    if (id) b.id = id;
    return b;
  }

  function show(i) {
    index = Math.max(0, Math.min(STEPS.length - 1, i));
    const step = STEPS[index];
    if (host.prepare) host.prepare(step.prepare || '');
    const last = index === STEPS.length - 1;
    card.textContent = '';
    const dots = document.createElement('div');
    dots.className = 'tour-dots';
    dots.setAttribute('aria-hidden', 'true');
    STEPS.forEach((_, n) => { const d = document.createElement('i'); if (n === index) d.className = 'on'; dots.append(d); });
    const title = document.createElement('h3');
    title.textContent = step.title;
    const text = document.createElement('p');
    text.textContent = step.text;
    const row = document.createElement('div');
    row.className = 'row';
    if (!last) row.append(button('Закончить обучение', 'linkish', end));
    const grow = document.createElement('span');
    grow.className = 'grow';
    row.append(grow);
    if (index) row.append(button('Назад', 'chip', () => show(index - 1)));
    row.append(button(last ? 'Начать работу' : index ? 'Далее' : 'Поехали', 'primary', () => (last ? end() : show(index + 1)), 'tourNext'));
    const count = document.createElement('span');
    count.className = 'muted small';
    count.textContent = (index + 1) + ' из ' + STEPS.length;
    card.append(dots, title, text, row, count);
    // Даём панелям открыться, прокручиваем к элементу и только потом ставим карточку.
    requestAnimationFrame(() => {
      const el = target(step);
      if (el) el.scrollIntoView({ block: 'center', inline: 'nearest' });
      setTimeout(position, 60);
    });
    card.querySelector('#tourNext').focus({ preventScroll: true });
  }

  function keys(e) {
    if (!card) return;
    if (e.key === 'Escape') { e.preventDefault(); end(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); if (index < STEPS.length - 1) show(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
  }

  function start() {
    if (card) return;
    shade = document.createElement('div');
    shade.id = 'tourShade';
    card = document.createElement('div');
    card.id = 'tourCard';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Обучение');
    document.body.append(shade, card);
    addEventListener('resize', position);
    addEventListener('scroll', position, true);
    addEventListener('keydown', keys, true);
    show(0);
  }

  function end() {
    if (!card) return;
    shade.remove();
    card.remove();
    shade = card = null;
    removeEventListener('resize', position);
    removeEventListener('scroll', position, true);
    removeEventListener('keydown', keys, true);
    local.set('tourDone', true);
    if (host.done) host.done();
  }

  window.Tour = {
    STEPS, start, end,
    init(hooks) { host = hooks || {}; },
    active: () => !!card,
    done: () => !!local.get('tourDone', false),
  };
})();
