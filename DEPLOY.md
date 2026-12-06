# GitHub Pages

1. Создать публичный репозиторий `angu1ss/gta6-tracker`.
2. Загрузить содержимое архива в корень ветки `main` (не сам ZIP). Для сайта обязательны `index.html`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`, `coordinates.json`, `.nojekyll` и документация об источниках. Остальные файлы нужны для воспроизводимой сборки.
3. Settings → Pages → Build and deployment → Deploy from a branch → main → / (root) → Save.
4. После успешного деплоя проверить https://angu1ss.github.io/gta6-tracker/. Адрес `/tracker/` не возникает автоматически: стандартный путь GitHub Pages соответствует имени репозитория.
5. Проверить вкладку карты, загрузку тайлов, offline после первого запуска, Safari и установку на домашний экран.
6. Для переноса прогресса с локального файла экспортировать JSON и импортировать на новом адресе.

Сборка: `python build-map.py`. Ключ локального прогресса оставлен прежним.

## v5.1

См. [MAP-V5.1.md](MAP-V5.1.md). Перед merge нужно получить полный локальный пакет GTADB Day и выполнить release gate; Settings → Pages не меняются. Тесты: `node --test tests/map-basemap.test.cjs`.
