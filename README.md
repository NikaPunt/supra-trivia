# Supra Trivia

A live trivia night you host yourself. Questions go up on a TV, everyone plays on their own phone with a room code and a team name, and the host runs the game from a browser. Only the host needs an account.

<p align="center"><img src="docs/img/hero.webp" alt="A question on the TV, and the same question on a player's phone" width="100%"></p>

It is one small Node server and one SQLite file, so it runs happily on a spare computer at home. The screenshots show the bundled sample trivia, played by made-up teams.

## A night with it

- **Players** lock in an answer on their phone and can change it until their guesses run out. Nobody learns what was right until the host reveals it. Several phones can [play as one team](docs/TEAMS.md).
- **The host** goes through each question in the same order: open, close, reveal, next. Answers that match are marked **Looks right**, and the host has the last word on points.
- **The TV** shows the room code, the questions, and the scores after each round. Text shrinks to fit, so long questions stay on one screen.
- **A secret theme** can link all the questions, with a bonus for the teams that work it out.

<table>
  <tr>
    <td width="33%"><img src="docs/img/projector-lobby.webp" alt="The TV showing the room code on a chalkboard under a grapevine"></td>
    <td width="33%"><img src="docs/img/projector-paused.webp" alt="The TV during a pause, with a bear leaning over the counter"></td>
    <td width="33%"><img src="docs/img/projector-final.webp" alt="The TV showing the final scores beside a toastmaster raising a horn"></td>
  </tr>
  <tr>
    <td align="center">Waiting for teams</td>
    <td align="center">The game is paused</td>
    <td align="center">Final scores</td>
  </tr>
</table>

## Hosting and writing

<table>
  <tr>
    <td width="50%"><img src="docs/img/console.webp" alt="The host console, with answers waiting to be marked"></td>
    <td width="50%"><img src="docs/img/builder.webp" alt="The builder, with question types beside the first round"></td>
  </tr>
  <tr>
    <td align="center">The console runs the game</td>
    <td align="center">The builder makes the trivia</td>
  </tr>
</table>

There are seven question types: question and answer, multiple choice, closest number, confidence sets, a final wager, N-some (name several things), and Final Jeopardy. [What each one does](docs/MODULES.md).

Every host starts with a 29-question sample to edit or delete. Before the night, a practice run with two bot teams lets you try every step, and **Ready to host?** lists anything that still needs checking.

## Four looks

Each device picks its own look. The default is a small Georgian tavern, inspired by the painter Niko Pirosmani. The others are a supper club, a printed quiz sheet and a game show.

<p align="center"><img src="docs/img/looks.webp" alt="The same question in all four looks" width="100%"></p>

## Running it yourself

You need Node 22 or newer (or Docker), an https address, and a Google OAuth client so hosts can sign in. Run only one copy at a time, because live games are held in memory.

```bash
npm install
cp .env.example .env                              # fill in the values
cp config/hosts.example.json config/hosts.json    # your email under admins
npm run dev
```

[docs/DEPLOY.md](docs/DEPLOY.md) covers Docker, Caddy, Cloudflare Tunnel, systemd and Fly.io, plus backups and updates.

The server is TypeScript on Fastify, and the pages are plain JavaScript with no build step. `npm test` runs the tests.

## Documentation

| For hosts | For whoever runs it | For changing it |
|---|---|---|
| [Running a game](docs/HOSTING.md) | [Deploying](docs/DEPLOY.md) | [Design and looks](docs/DESIGN.md) |
| [Question types](docs/MODULES.md) | [Players, hosts and admins](docs/ROLES.md) | [Adding a question type](docs/MODULES.md) |
| [Scoring](docs/SCORING.md) | [Logs and game records](docs/LOGGING.md) | [Bugs found and fixed](docs/BUGS.md) |
| [Playing as a team](docs/TEAMS.md) | [Limits the server enforces](docs/LIMITS.md) | |
| [Writing good questions](docs/GUIDELINES.md) | | |
| [Theme ideas](docs/THEME_BANK.md) | | |

## License

[MIT](LICENSE). The bundled fonts keep their own open licences, noted in `public/fonts/README.txt`.
