/* Настройки владельца площадки. Этот файл публичный: НЕ вписывайте сюда ключи и токены. */
window.BLOCKO_CONFIG = {
  // Адрес Apps Script (…/exec) из backend/Code.gs: подтягивает название, цвет и иконку сайта. Можно оставить пустым.
  backendUrl: '',
  // Репозиторий вида 'Dev-Geniy/blocko-app'. Пусто: определится по адресу GitHub Pages.
  repo: '',
  // Кошельки для донатов. Пример: { label: 'USDT', network: 'TRC-20', address: 'T...' }
  wallets: [
    { label: 'USDT', network: 'TRC-20 (TRON)', address: 'TUzZTShJoWE889oA6sT5RRqRuY1efsvsFH' },
  ],
};
