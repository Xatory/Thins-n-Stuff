// Регистрация service worker — только в production-сборке (в dev его нет).
// Оболочку приложения и фото кэширует Workbox (vite-plugin-pwa, конфиг в vite.config.ts);
// данные и очередь лежат в IndexedDB и от service worker не зависят.

// Новый service worker встаёт сразу (skipWaiting в конфиге плагина), но страницу
// перезагружаем, только когда приложение свёрнуто — чтобы не терять открытую форму
const reloadWhenHidden = () => {
  let reloading = false;
  const reload = () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  };
  if (document.visibilityState === 'hidden') {
    reload();
    return;
  }
  const onVisibility = () => {
    // вернулись в приложение раньше, чем обновилось, — ждём следующего сворачивания
    if (document.visibilityState === 'hidden') reload();
  };
  document.addEventListener('visibilitychange', onVisibility);
};

export const registerServiceWorker = () => {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  // первый захват управления (после установки) — не обновление, перезагрузка не нужна
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const firstControl = !controlled;
    controlled = true;
    if (!firstControl) reloadWhenHidden();
  });

  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      // приложение с экрана «Домой» живёт неделями: обновления проверяем при возврате в него
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void registration.update();
      });
    })
    .catch(() => {
      // без service worker приложение работает, но без сервера не откроется
    });
};
