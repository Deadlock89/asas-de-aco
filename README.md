# Asas de Aço

Jogo de combate aéreo arcade, visto na 3.ª pessoa, que corre no browser (Three.js) com multijogador na rede local (Node.js + WebSocket).

## Como jogar

1. Dá dois cliques em **JOGAR.bat**, ou numa consola corre `npm install` uma vez e depois `npm start`.
2. O browser abre em `http://localhost:3000`.
3. Para outra pessoa da tua rede se juntar, ela abre no browser o endereço que aparece na consola e na sala multijogador (por exemplo `http://192.168.1.132:3000`).
   - Da primeira vez, o Windows pode perguntar se permites o Node.js na rede: aceita em **Redes privadas**.

## Modos

- **Treino**: destrói casas, carros, bidões de petróleo (explodem em cadeia) e depósitos de combustível, sem inimigos.
- **Combate contra IA**: 1 ou 2 inimigos, com dificuldade, limite de abates e limite de tempo à escolha.
- **Multijogador (LAN)**: todos contra todos, ou cooperativo contra 1 ou 2 bots. Também é possível entrar numa partida já a decorrer.

## Controlos

Rato para apontar · Botão esquerdo/Espaço para o canhão · Botão direito/F para o míssil · W/S para o motor · Shift para o turbo · A/D para rodar · Q/E para o leme · V para a câmara · Tab para as pontuações · M para o som · Esc para a pausa

## Estrutura

- `server.js`: servidor HTTP e salas multijogador
- `public/js/world.js`: ilhas, montanhas, desfiladeiro, arcos de pedra, oceano, céu
- `public/js/plane.js`: modelo do avião e pinturas
- `public/js/flight.js`: modelo de voo
- `public/js/weapons.js`, `effects.js`, `targets.js`, `ai.js`, `hud.js`, `ui.js`, `audio.js`, `session.js`, `main.js`
