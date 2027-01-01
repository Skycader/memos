# Обновления зависимостей

Журнал обновлений фреймворка и тулчейна. Записывать сюда каждый мажорный/минорный апгрейд:
дата, ветка, хэш коммита **до** обновления, что обновилось, что проверено, нюансы.

---

## Angular 17 → 18

- **Дата:** 2027-01-02
- **Ветка:** `chore/angular-upgrade`
- **Коммит до обновления:** `e4e187a` (`feat: add console banner and memos.help reference`)
- **Node:** v24.22.1, npm 10.9.3

### Что обновилось

- `@angular/*` → `18.2.14`, `@angular/ssr` → `18.2.21`
- `@angular/cli` / `@angular-devkit/build-angular` → `18.2.21`
- `typescript` → `5.5.4`, `zone.js` → `0.14.10`
- миграции ядра прошли, изменений в коде не потребовалось
  (`angular.json` не менялся, только `package.json` и `package-lock.json`)

Команда:

```bash
npx ng update @angular/cli@18 @angular/core@18
```

### Проверки

- `tsc` app и spec — чисто
- `ng build` — успешно (только старые warnings про budget)
- Karma headless — **464 SUCCESS**

### Нюансы

- Node 24 всё стерпел, но официально Angular 18 поддерживает Node 18.19 / 20.11 / 22;
  если понадобится — добавить `.nvmrc` с Node 22 LTS.
- Осталась опциональная миграция `ng update @angular/cli --name use-application-builder`
  (переезд на пакет `@angular/build`); не применялась — шаг был «простой», можно сделать
  отдельно/на 20-й версии.
- Запущенный `ng serve` на 3500 надо перезапустить, чтобы подхватить новые `node_modules`.
