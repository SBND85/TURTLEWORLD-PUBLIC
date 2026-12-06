# Turtleworld

거북이 세상 — 생활 관리 앱. 가계, 일정, 식사, 운동, 메모를 한 곳에서 적습니다.

Turtleworld is a life management app for a shared household: a budget, a calendar, meals, exercise, and notes.

Maple Court, Avery Chen, and Riley Okonkwo are fictional. The amounts and plans in this repository are sample data for a local demo, not a real household.

## Run

Node.js 22.5 or newer. There are no package dependencies.

```bash
npm test
npm start
```

Open http://127.0.0.1:8787

Choose Avery Chen or Riley Okonkwo. The choice is a local sample switcher stored in a cookie. It is not an account system. Shared pages show the household. Exercise and private notes stay with the person who wrote them.

Records are kept in `data/turtleworld.sqlite`, which git ignores. Delete that file and start again to restore the sample.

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
