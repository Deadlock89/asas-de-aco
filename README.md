# Asas de Aço · Steel Wings

**▶ Jogar / Play: https://deadlock89.github.io/asas-de-aco/**

Jogo de combate aéreo arcade, visto na 3.ª pessoa, que corre no browser (Three.js). Em português e inglês.

*Arcade air combat in third person, running in the browser (Three.js). In Portuguese and English. English instructions below.*

## Como jogar

Abre o link acima. Não é preciso instalar nada.

### Jogar com um amigo pela internet

1. Escolhe **Multijogador online** e depois **Criar sala**.
2. Carrega em **Copiar link** e envia o link ao teu amigo (por exemplo `…/asas-de-aco/#sala=K7M3Q`).
3. O teu amigo abre o link e entra logo na tua sala. Também pode escrever o código da sala no menu.
4. O anfitrião escolhe o modo e carrega em **Começar partida**.

A ligação é direta entre os browsers (WebRTC). O serviço gratuito do [PeerJS](https://peerjs.com) só serve para os browsers se encontrarem. Quem cria a sala é o anfitrião: a sala acaba quando ele fecha a janela.

### Na rede local (opcional)

1. Dá dois cliques em **JOGAR.bat**, ou numa consola corre `npm install` uma vez e depois `npm start`.
2. O browser abre em `http://localhost:3000`.
3. Quem estiver na mesma rede abre o endereço que aparece na sala (por exemplo `http://192.168.1.132:3000`) e escolhe **Multijogador na rede**.
   - Da primeira vez, o Windows pode perguntar se permites o Node.js na rede: aceita em **Redes privadas**.

## Modos

- **Treino**: destrói casas, carros, bidões de petróleo (explodem em cadeia) e depósitos de combustível, sem inimigos.
- **Combate contra IA**: 1 ou 2 inimigos, com dificuldade, limite de abates e limite de tempo à escolha.
- **Multijogador**: todos contra todos, ou cooperativo contra 1 ou 2 bots. Também é possível entrar numa partida já a decorrer.

## Controlos

Rato para apontar · Botão esquerdo/Espaço para o canhão · Botão direito/F para o míssil · W/S para o motor · Shift para o turbo · A/D para rodar · Q/E para o leme · V para a câmara · Tab para as pontuações · M para o som · Esc para a pausa

---

## English

**How to play:** open the link above, nothing to install. Pick the language (PT/EN) in the main menu.

**Play with a friend over the internet:** choose **Online multiplayer**, then **Create room**. Press **Copy link** and send it to your friend, who joins your room straight away. You can also type the room code in the menu. The host picks the mode and presses **Start match**. The connection is direct between browsers (WebRTC via PeerJS). The room ends when the host closes their window.

**On a local network (optional):** run `npm install` once, then `npm start`, and open `http://localhost:3000`. Others on the same network open the address shown in the room and choose **LAN multiplayer**.

**Controls:** mouse to aim · left button/Space for the cannon · right button/F for missiles · W/S throttle · Shift boost · A/D roll · Q/E rudder · V camera · Tab scores · M sound · Esc pause.

---

## Estrutura do código

- `public/`: o jogo inteiro, como site estático (é isto que o GitHub Pages publica)
  - `js/world.js`: ilhas, montanhas, desfiladeiro, arcos de pedra, oceano, céu
  - `js/plane.js`: modelo do avião e pinturas
  - `js/flight.js`: modelo de voo
  - `js/netcore.js`: lógica da sala multijogador (partilhada pelo servidor LAN e pelo anfitrião online)
  - `js/p2p.js`: multijogador online (WebRTC / PeerJS)
  - `js/i18n.js`: textos em português e inglês
  - `js/weapons.js`, `effects.js`, `targets.js`, `ai.js`, `hud.js`, `ui.js`, `audio.js`, `session.js`, `main.js`
  - `lib/`: three.js e PeerJS, copiados de `node_modules` com `npm run vendor`
- `server.js`: servidor para a rede local (ficheiros + WebSocket)
- `index.html` (na raiz): o GitHub Pages publica o repositório a partir de `main`; esta página só reencaminha para `public/`
