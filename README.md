# Turtleworld

거북이 세상 — 생활 관리 앱. 가계, 일정, 식사, 운동, 메모를 한 곳에서 적습니다.

Turtleworld is a life management app. You enter a household budget, calendar, meals, exercise, and notes. This repository does not include anyone's records.

## Run

Node.js 22.5 or newer. There are no package dependencies.

```bash
npm test
npm start
```

Open http://127.0.0.1:8787

The first screen asks for your name and a household name. The budget, calendar, and meals are then shared with people you add on this device. Exercise and private notes stay with the person who wrote them.

Records are kept in `data/turtleworld.sqlite`, which git ignores. Delete that file to start over.

`PORT` and `HOST` change the local server. The default host is `127.0.0.1` and the default port is `8787`.

## What you can record

| Area | What it is |
| --- | --- |
| Budget | Household income and expenses for a month |
| Calendar | Shared events on a month grid |
| Meals | Breakfast, lunch, dinner, and snacks |
| Exercise | Your own workouts |
| Notes | A private note, or one the household can read |

## License

MIT
