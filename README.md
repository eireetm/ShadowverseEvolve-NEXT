# SVEN — SVE NEXT

**[中文](#中文) · [English](#english)**

---

<a id="中文"></a>

## 中文

《Shadowverse: Evolve》（影之诗：进化对决）实体卡牌游戏的非官方对战引擎、AI 和客户端。规则由引擎自动处理，可以对战 AI、联机、组卡组、看录像，支持PC和安卓等平台。仅用于个人学习和测试。

### 内容

- **Core（规则引擎，`@sve/core`）**
  - 纯 TypeScript，结果确定，可以在没有界面的环境里运行，不依赖界面或文件。
  - 按综合规则（v1.26.1）逐条实现，规则判断都注明条款编号。
  - 支持 57 个卡包的 3,686 个卡牌定义，共 7,573 个印刷版本，异画共用同一个定义（卡面印着另一个名字的异画也是）。
- **Bot（`@sve/bot`）**：界面上有四个难度，只用 Core 的公开 API：
  - Bot-简单：贪心，每个决策都模拟所有候选回答，评估局面后选最好的；
  - Bot-中等：规划整个回合，再模拟对手的下一回合，只用玩家看得到的信息；规划之前先找"确保能赢"的斩杀：在几个对手手牌和牌序的抽样里都能赢、对手应对也挡不住才执行；
  - Bot-中等v2：和中等一样公平，但看两回合（自己的回合、对手的回合、自己的下一回合），每次规划抽 3 种对手的手牌和牌序，搜得也更宽；比中等强、比困难弱，想得更久（手机 App 上只看一回合、只抽一种，但仍比中等搜得宽）；
  - Bot-困难：同样规划（同样先找斩杀），但直接透过引擎读完整的局面（对手的手牌、双方牌堆的顺序）；而且看得更远：每种打法都接着模拟对手的回合和自己的下一回合，再比较（手机上只模拟到对手的回合，想得快些）。
  - 中等、中等v2 和困难都带着复盘对局后做的修正：估值算上 PP（上限和没用完的）和对手下回合看得到的斩杀，对手的结束阶段也会用快速卡，入场曲的条件不满足时一般不白打，换牌前模拟之后几个回合再决定换不换。`npm run bot:arena` 里这一版叫 medium-next、medium-v2、hard-next；medium、hard 是修正之前的中等、困难（hard-next 还搜得更宽）。
  - 电脑上，中等、中等v2 和困难规划自己的回合时，把一个动作连同它带来的所有选择当作一步来搜，要连着走很多步的打法更容易想到，想得也稍久一些。困难想对手的下一回合和自己再下一回合时也这样搜，比以前想得久一些（仍比中等v2 快）。`npm run bot:arena` 里它们叫 medium-next-macro、medium-v2-macro、hard-next-macro-in。手机 App 上暂时还是 medium-next、medium-v2、hard-next。
  - 另有试验版 medium-beta（修正之前的中等加上按消费曲线换牌、主战者体力的价值曲线，不作弊），只在 `npm run bot:arena` 里。
- **GUI（`@sve/gui`）**：Web 界面（Vite + React），引擎和 Bot 在 Web Worker 里运行。
  - 牌桌按场地图摆放，点击或拖拽操作，有动画、箭头和音效；
  - 组卡界面：筛选、异画、赛制和禁卡表、卡组码；
  - 录像、复现包（逐字节重现一局）、撤销 / 倒回、手动调试；
  - 联机：P2P（不需要服务器），或者经过自己架的联机服务器（`@sve/server`）；
  - 界面和卡牌文本都可以切换中文、英文、日文和 Traditional Chinese（由中文转换，用 OpenCC 的词典）；
  - 外观、声音、字体都可以换成自己的文件（见"自定义资源"）；衍生物在对局里显示哪个印刷版本的卡图，可以在设置页的"衍生物卡图"里选。
- **安卓版**：同一个界面装进安卓 WebView（Capacitor），手机横屏、竖屏都能玩（设置页的"屏幕设置"：自动 / 横屏 / 竖屏）。

### 声明

- 这是非官方的同人项目，与 Cygames、Bushiroad 等官方无关，不做商业用途。
- 仓库**不包含任何卡图、卡牌文本、官方美术或声音**。
- 想看到卡图等内容，请把自己的图片放进 `packages/gui/public/`（见"自定义资源"）。

### 环境

- Node.js 24.x 和 npm（使用 npm workspaces）。
- 端到端测试使用本机安装的 Chrome，Playwright 不另外下载浏览器。
- 打安卓 APK 需要 Android Studio（自带 JDK 和 SDK）。

### 快速开始

```bash
npm install
npm run dev:gui
```

- `npm run dev:gui` 启动开发服务器。
- 页面打开就是主界面。引擎在后台加载几秒，加载完"对战 AI"才能点。
- 开发服务器只监听本机，改了界面代码，页面会自动刷新。端口被占用时换下一个，也可以用 `SVE_GUI_PORT` 指定。

### 常用命令

在仓库根目录执行：

| 命令 | 作用 |
|---|---|
| `npm run dev:gui` | 启动 GUI 开发服务器并打开浏览器 |
| `npm run build:gui` | GUI 的生产构建（`packages/gui/dist/`），用 `npm run preview -w @sve/gui` 查看 |
| `npm test` | 全部单元测试（Vitest：Core、Bot、GUI、工具） |
| `npm run typecheck` | 类型检查（源码、测试、工具） |
| `npm run test:gui` | GUI 的端到端测试（Playwright） |
| `npm run android:apk` | 打安卓 APK（见"安卓版"） |
| `npm run ios:ipa` | 打 iOS 的 IPA（见"iOS 版"，要在 Mac 上） |
| `npm run release:pc -- --zip` | 打 PC 发行版（见"发行版"） |
| `npm run release:server` | 打联机服务器的安装包 |
| `npm run card -- <卡号>` | 查一张卡：各语言文本、日文类型、相关卡、官方 QA、脚本状态 |
| `npm run qa -- <词> [词…]` | 搜官方 QA（日文，仅在资源内有时）：列出每个词都有的 QA，以及它们在哪些卡上。中文的游戏用语和中英文卡名会换成日文去搜；`"甲\|乙"` 是有一个就行；`--all` 显示全部。和查卡一样要本机的卡牌素材 |
| `npm run bench` | 性能基准：随机对局、复制和抽样一局、Bot 每个决策的耗时 |
| `npm run bot:arena -- [局数] [A] [B]` | Bot 互打（easy / medium / hard，电脑界面难度的 medium-next-macro / medium-v2-macro / hard-next-macro-in（困难之前是 hard-next-macro），它们换掉的 medium-next / medium-v2 / hard-next（手机 App 用这三个预设，但只看一回合、搜索缩小；这里不缩），试验版 medium-beta；sve-fool / sve-good / sve-planner 是模仿 SVE Simulator 三个 AI 的对照组，只用于测试）：示例卡组，两局一组交换座位、轮流打遍所有卡组组合，打印按"对"计分的得分和 95% 区间、先后手、先手胜率、回合数、每副卡组的得分和思考时间。`--decks sd01,sd02` 选卡组（`train` / `holdout` / `legal`：`tools/rl/decksets.json` 的卡组集，按标准赛制和它的禁卡表检查），`--mirror` 双方用同一副，`--workers 8` 多进程一起打，`--seed` 换一批对局，`--independent` 每局单独的种子，`--range a-b` 只打其中一段，`--out 文件夹` 存下每一局（可重放的记录 `games.jsonl.gz`）和报告，`--replays N` 把前 N 局存成对局界面能打开的录像。`medium:identity`（把手写估值从外面传进去，应和 medium 完全一样）和 `medium:negated`（估值反过来，应该几乎全输）用来检查估值接口 |
| `npm run rl:verify -- 文件夹` | 重放 `bot:arena --out` 存下的对局：每个输入是否合法、结果是否和记录一样 |
| `npm run release:train -- --zip` | 打"训练数据包"：给帮忙跑对局的人 |
| `npm run rl:ingest -- 文件夹` | 收下训练数据包里的对局：检查后并进数据集 |
| `npm run rl:coverage -- 文件夹` | `bot:arena --out` 存下的对局里，每种决定 Bot 实际比较了几个答案：重放每一局，对每个决定用引擎列出全部合法答案，和规划型 Bot 会比较的答案数对照；"有好几个合法答案、却只比较一个"的决定类型（盲区）排在前面，写明理由的列为"有意为之"。`--games N` 只看前 N 局 |
| `npm run rl:behaviour -- 文件夹` | `bot:arena --out` 存下的对局里的行为统计：守护在自己回合横置登场的比例、能用速攻的时机和用了几次、对局结束时先后手各剩多少进化点和超进化点、回合结束时手里还有打得出的从者的比例。用来比较新旧两版 Bot（同门互打的胜率看不出共同的盲区）。`--games N` 只看前 N 局 |
| `npm run rl:lethal -- 文件夹` | 统计 `bot:arena --out` 存下的对局里漏掉的斩杀：重放每一局，在每个己方主要阶段的决定上用宽搜索找"确保能赢"的斩杀（换 6 个公平抽样都能赢、对手应对也挡不住），找到了那回合却没赢就算漏掉；打印有漏斩杀的局数、漏的一方后来输掉的局数。较慢（每局几秒），`--games N` 只看前 N 局，`--workers N` 多进程 |
| `npm run bench:throughput -- [random\|easy\|medium\|hard]` | 整台电脑一分钟能打多少局：多个进程同时开始（`--workers N`，默认 CPU 线程数），各打 `--seconds` 秒 |
| `npm run build:cards` | 从抓取的卡牌数据（仓库旁边的 `assets/`，先行测试版的卡包读仓库旁边的官方日文卡表（登记在 `packages/core/src/data/preview.ts`，现在没有），社区 DIY 卡包的卡表在 `packages/core/src/data/custom.ts`）重新生成 `packages/core/data/*.json` |
| `npm run scripts:index` | 新增卡牌脚本后，重新生成脚本注册表（`packages/core/src/script/<卡包>/index.ts`） |
| `npm run cards:status` | 生成每张卡的实现和测试状态表（写到 `docs/card-status*.md`） |
| `npm run rules:clauses` | 从综合规则的 PDF（仓库旁边的 `rules/`）提取条款编号表 `tools/data/cr-clauses.json`；`-- --lang ja` 提取日文版的 `tools/data/cr-clauses-ja.json`（日文版先出的条款，代码里写成 "CR JP 编号"） |
| `npm run rules:index` | 生成"条款 → 代码 / 测试"对照表（写到 `docs/rules-index.md`） |

环境变量：

| 变量 | 作用 |
|---|---|
| `SVE_ASSETS_DIR` | 本机素材文件夹（卡图、`Misc/`），默认是仓库旁边的 `assets/` |
| `SVE_GUI_PORT` | 开发服务器的端口，默认 5173 |
| `SVE_E2E_PORT` | 端到端测试的端口，默认 5199 |
| `SVE_E2E_CHANNEL` | 端到端测试用的浏览器，默认 `chrome`，也可以是 `msedge` |
| `SVE_E2E_HEADED=1` | 端到端测试时显示浏览器窗口 |
| `SVE_MONKEY_GAMES=18` | 端到端测试里随机乱点，多打几局 |
| `SVE_E2E_ONLINE=1` | 端到端测试里也测经过公共中转的联机（需要外网） |
| `BOT_GAMES=200` | Bot 的长时间对局测试（`npx vitest run packages/bot`） |

### 目录结构

```
packages/
  core/                 规则引擎（@sve/core）
    src/
      model/            数据类型：游戏状态、卡牌定义、决策和回答
      data/             卡牌 JSON → 卡牌定义（规范化、异画合并、卡牌数据库）
      engine/           规则引擎：flow/（回合流程）、abilities/（能力）、actions/（第 5 章的动作）、
                        state/（区域、数值）、effects/（给卡牌脚本用的接口）、runtime/（执行框架）
      script/           卡牌脚本：script/<卡包>/<卡号>.ts，一个卡牌定义一个文件
      events/ view/     对外事件；按玩家视角过滤隐藏信息
      sets/             各卡包的卡牌数据和脚本注册表
      testing/          测试工具（对局脚本、随机 agent、不变量检查）
    data/               卡牌数据（<卡包>.json和<卡包>_<语言>.json，由 build:cards 生成）
    test/               规则测试、卡牌测试、整局测试
  bot/                  Bot（@sve/bot），只用 Core 的公开 API
  server/               联机服务器（@sve/server）：按房间号转发消息、密钥、上限；scripts/ 里是安装脚本和打包
  gui/                  界面（@sve/gui）
    index.html
    vite.config.ts
    host/               本机服务层（Node，Vite 插件）：卡图、自定义资源、卡组文件、录像的 /api/*
    src/
      app/              主界面、设置、应用状态、卡池目录
      engine/           后台线程（引擎和 Bot）、消息协议
      game/             对局画面：牌桌、动画、卡牌、决策窗口、日志、调试
      decks/            组卡界面、卡组文件格式、卡组码、文本编辑器
      formats/          赛制和禁卡表
      net/ online/      联机
      replays/          录像
      resources/        自定义资源的查找、主题、音效
      host/             文件的读写：电脑上调用本机服务层，安卓上读写手机里的文件
      i18n/             界面文字（英文、中文、日文；Traditional Chinese 由中文转换）
      styles/           内置样式
    public/             玩家的自定义资源
    decks/samples/      示例卡组
    replays/            保存的录像
    restrictions/       禁卡表，一个文件一张（格式见其中的 README.md）
    android/            安卓工程（Capacitor）
    ios/                iOS 工程（Capacitor，Xcode）
    scripts/            打安卓 APK、生成示例卡组
    test/               单元测试（随 npm test 运行）
    tests/e2e/          端到端测试（Playwright）
tools/                  卡牌数据构建、查卡、条款提取和核对、卡牌状态、性能基准、Bot 互打和对局记录的检查（`rl/`：训练和测试用的卡组集、生成数据的任务 `rl/jobs/`；`train/`：训练数据包）
```

依赖方向：`gui` → `bot` → `core`。Core 不知道界面和 Bot 的存在。

### 自定义资源

游戏的外观和声音都可以用自己的文件替换或补充，不用改代码。

**查找顺序**，先找到的优先：
1. `packages/gui/public/` 里你自己的文件；
2. 本机素材文件夹：默认是仓库旁边的 `assets/`，`SVE_ASSETS_DIR` 可改。
   - 卡图是 `<卡号>/<卡号>.webp`，双面卡的背面是 `<卡号>_back.webp`；
   - 社区 DIY 卡包（例如 DIY01）的卡图放在 `assets/` 旁边、以卡包命名的文件夹里：`DIY01/DIY01-001.png`；
   - `Misc/` 里放场地、卡背等图片（见本节最后）；
3. 内置的样子（纯色和文字）。声音没有内置的，没有文件就不响。

**规则**：
- 文件名（不含扩展名）要完全一致，区分大小写。
  - 图片可以是 `png`、`jpg`、`jpeg`、`webp`、`gif`、`avif`；
  - 声音可以是 `mp3`、`ogg`、`wav`、`m4a`；
  - 都按这个顺序找，同名的只用第一个。
- 界面启动时读一次文件清单。放进新文件后刷新页面；图片有缓存时按 Ctrl+F5。
- 按卡查找的资源，先找印刷编号（如 `BP01-SL01`，每个异画各有一个），再找卡牌定义编号（如 `BP01-001`）。给本体放一个文件，所有异画都会用它。
- 编号里的 `Ⓢ`（如 `BP03-LDⓈ01`）在文件名里也可以写成普通的 `S`（`BP03-LDS01.png`）。

**图片**（下表的路径都在 `public/` 下，省略扩展名）

| 文件 | 用途 |
|---|---|
| `images/cards/<编号>` | 卡图；双面卡的背面是 `images/cards/<编号>_back` |
| `images/cards/unknown` | 卡图缺失时的替代图（上面会写出卡名） |
| `images/backs/default` | 主卡组的卡背（牌堆、背面朝上的卡、对手的手牌） |
| `images/backs/evolve` | 进化牌组的卡背（没有时用主卡组的卡背） |
| `textures/board/field` | 一方的场地，对手的是同一张图旋转 180°。牌桌按原图（1586×992）上的格子摆卡，换图时要保持同样的尺寸和格子位置 |
| `textures/menu/background_m` | 主界面的背景（设置、开局页也用） |
| `textures/menu/background_d` | 组卡界面的背景（没有时用主界面的） |
| `textures/menu/background_f` | 对局画面的背景 |
| `textures/icons/<图标名>` | 卡牌文本里的图标（见下） |

图标名：`fanfare`、`lastwords`、`act`、`evolve`、`engage`、`quick`、`q`、`ub`、`feed`、`ride`、`adv`、`cost00` … `cost10`、`costX`、`attack`、`defense`、`forestcraft`、`swordcraft`、`runecraft`、`dragoncraft`、`abysscraft`、`havencraft`。

**声音**（音量在设置页调）

| 文件 | 什么时候放 |
|---|---|
| `audio/bgm/menu`、`audio/bgm/deck`、`audio/bgm/battle` | 背景音乐：主界面、组卡界面、对局中。循环播放，换界面时淡入淡出 |
| `audio/sfx/<名字>` | 通用音效，名字见下表 |
| `audio/cards/<编号>-p` | 这张卡被使用时（所有卡都可以有） |
| `audio/cards/<编号>-a` | 这只从者攻击时 |
| `audio/cards/<编号>-d` | 这只从者被破坏时 |
| `audio/cards/<编号>-e` | 这只从者进化、超进化时 |
| `audio/cards/<编号>-s<序号>` | 使用这张卡的某个能力时，例如 `BP02-001-s2`。序号是这个能力在卡牌脚本里的顺序，从 1 开始，进化能力也算一个 |
| `audio/cards/<主战者编号>-start` | 这位主战者的玩家的回合开始时 |
| `audio/cards/<主战者编号>-hurt-s1`、`-hurt-s2`、`-hurt-s3` | 这位主战者一次受到 1 到 3 点伤害时，轮流放 |
| `audio/cards/<主战者编号>-hurt-l1`、`-hurt-l2` | 这位主战者一次受到 4 点以上伤害时，轮流放。只有一句的话可以叫 `-hurt`，轻重都放它 |
| `audio/cards/<主战者编号>-greet`、`-thank`、`-apologize`、`-applaud`、`-shock`、`-confuse`、`-taunt` | 这位主战者的玩家发快捷聊天时，依次是"你好。""谢谢你。""对不起……""真棒！""怎么回事？""令人困惑……""我必将胜利！" |

通用音效（36 个）：

| 名字 | 什么时候响 |
|---|---|
| `draw` | 抽牌 |
| `search` | 检索（搜寻）并公开、或从墓场加入手牌的卡，以及被公开的手牌，在牌桌上展示时（对手的卡翻开，自己的卡抖动） |
| `spell`、`follower`、`amulet` | 使用法术、从者、护符（没有时用 `play`） |
| `play` | 以上三种共用的后备 |
| `activated` | 使用起动能力（进化除外：进化放 `evolve`） |
| `attack-select` | 从者宣言攻击，红色箭头出现时（没有时用 `target`） |
| `attack` | 从者的攻击打中时（攻击没有进行到交战就不响） |
| `damage`、`leader-damage` | 从者、主战者受到伤害（主战者的没有时用 `damage`） |
| `destroy` | 破坏 |
| `evolve`、`super-evolve` | 进化、超进化（超进化的没有时用 `evolve`） |
| `heal`、`heal-2`、`heal-3` | 回复 1 点、2 点、3 点以上（后两个没有时用 `heal`） |
| `buff` | 获得攻击力、生命值 |
| `target`、`target-multi` | 效果选择了一张、几张卡（后一个没有时用 `target`） |
| `token` | 生成衍生物 |
| `banish`、`banish-deck` | 消失、从牌堆消失（后一个没有时用 `banish`） |
| `discard` | 舍弃 |
| `bounce` | 回到手牌 |
| `counter`、`counter-down` | 放置、取除指示物（后一个没有时用 `counter`） |
| `shuffle` | 洗切牌堆 |
| `dice` | 掷骰子（牌桌中间的骰子窗口里，骰子转动时；侧边栏"调试"里勾了"关闭骰子动画"时没有窗口，也不播） |
| `turn`、`turn-opponent` | 你的、对手的回合开始（后一个没有时用 `turn`） |
| `quick` | 快速提示弹出 |
| `game-start` | 对局开始 |
| `win`、`lose` | 胜、负 |
| `click` | 界面点击 |

- 有语音就不放对应的通用音效：`-p` 代替 `spell` / `follower` / `amulet`，`-a` 代替 `attack-select` 和 `attack`，`-d` 代替 `destroy`，`-e` 代替 `evolve` / `super-evolve`，`-s<序号>` 代替 `activated`，`-hurt…` 代替 `leader-damage`，`-start` 代替 `turn` / `turn-opponent`。随后抽牌、造成伤害等照常有声音。
- 文件坏了放不出来时，自动换成下一个：语音换成通用音效，细分的通用音效换成括号里的那个。
- 能力的语音等别的语音说完才放，一连串能力只说第一个。有的能力要效果真的发生了才说，例如场上放不下、没有召唤成功就不说。
- 进化后的从者，先找进化卡的编号，再找原来那张卡的编号。双面的进化卡翻到背面时，编号后面加 `_back`（`BP08-003_back-e`）。
- 主战者的声音：所有人都听自己电脑上的这个文件。双职业时用对局里在前面的那张主战者（一般是主战者 1）。

**卡牌文本**
- `text/<卡包>_<语言>.json`（例如 `text/BP22_cn.json`；语言是 `en`、`cn`、`ja`）：卡牌的能力文本，格式和 `packages/core/data/<卡包>_<语言>.json` 完全一样，可以复制一份来改。
- 有这个文件时，这个卡包这种语言的文本全部用它的：文件里没有列出的卡就没有这种语言的文本（显示别的语言的）。别的卡包、别的语言不变。卡名不在这里（在 `packages/core/data/<卡包>.json`）。
- 没有这个文件时：开发服务器用本机的 `packages/core/data/<卡包>_<语言>.json`；发行版和手机 App 本身没有卡牌文本（PC 版的 `-private` 包把文本放在 `public/text/` 里）。
- 只影响显示：规则、Bot 和联机都不读卡牌文本，联机时每个人看到的是自己的。文件读不了时会提示，并显示本机的文本。
- 启动游戏时读取（手机上在设置里点"重新读取"也会读）。繁体中文由 `cn` 的文本转换。

**字体和样式**
- `fonts/<任意名>`：字体文件，在 `theme.css` 里用 `@font-face` 引用。
- `theme.css`：在内置样式之后加载，可以覆盖任何颜色、大小和字体。界面元素的类名都以 `sve-` 开头。例如：

```css
:root {
  --sve-ui-alpha: 0.88;       /* 面板、窗口、按钮的不透明度（1 为完全不透明） */
  --sve-area-alpha: 0.25;     /* 组卡界面的卡组区和卡池 */
  --sve-background-dim: 0.2;  /* 背景图压暗的程度（0 为不压暗） */
  --sve-accent: #f0b429;      /* 强调色 */
  --sve-card-base: 96px;      /* 牌桌以外的卡牌大小 */
  font-family: "My Font", sans-serif;
}
@font-face {
  font-family: "My Font";
  src: url("/fonts/MyFont.woff2") format("woff2");
}
```

### 卡组

- **卡组文件**：`packages/gui/decks/<名字>.json`，也可以放在子文件夹里，`samples/` 里是示例卡组。

```json
{ "format": "sve-deck", "version": 1, "name": "My deck", "leader": "SD01-LD01",
  "main": { "SD01-011": 3 }, "evolve": { "SD01-004": 2 }, "notes": "备注" }
```

  - 键是印刷编号，异画用哪个编号都可以。
  - 双职业的卡组多一个 `leader2`。
- **组卡界面**：主菜单"构筑卡组"。
  - 点击或拖拽加入，右键或拖回卡池移除；也可以用左边卡牌面板上方的"+1""−1"给卡组加减一张正在看的这张卡。
  - "文本编辑"用文字编辑卡组（每行一张，如 `3 SD01-011`）。
- **卡组码**：组卡界面的"卡组码…"。
  - 把卡组变成一行文字（`SVE1-…`）分享，粘贴就能导入；
  - 也能导入 SVE Simulator（另一个模拟器）的卡组码，按卡名找卡。
- **赛制和禁卡表**：
  - 赛制有标准、双职业（综合规则附录 B-2）、无限制；
  - 禁卡表（亚洲、欧美、中国大陆）在 `packages/gui/restrictions/`，每张一个文件；
  - 组卡时只提醒不符合的地方，开局时不符合就不能开始。

### 联机

主菜单"联机对战"。两种方式。最上面填你的名字：对手、观战者和大厅都会看到，对局里也显示在玩家信息框里。

- **使用服务器**：有人架了联机服务器、并且给了配置时，联机界面最上面是"使用服务器（服务器的名字）"。
  - 先选好赛制、禁卡表、先后手，再"创建房间"，把 6 位房间号发给对方；对方在同一栏输入房间号，点"加入"或"观战"。进房间以后房主还能改规则。
  - 所有消息都经过服务器；房间号输错会马上提示"房间不存在"；对方看不到你的 IP。
  - 配置：设置 → 联机 →"修改服务器配置"（联机界面里也有这个按钮），粘贴服务器的主人给你的文字，可以先"测试连接"。
  - **几台服务器**：配置里可以写几段 `[server]`，一台一段。大厅同时列出这几台的房间，每个房间写着在哪台；创建前可以选"在哪台服务器建房"（不选就是第一台）；用房间号加入时，每台都会找。
  - **大厅**：列出公开的房间（"xxx的房间"、规则、等待对手还是对局中、观战人数），点"加入"或"观战"就能进。创建时取消"在大厅里公开这个房间"，就只能用房间号进。
  - **随机匹配**：服务器那一栏的"随机匹配"是单独的页面。选好赛制、禁卡表和卡组，点"开始随机匹配"，程序会在所有配置的服务器上随机进入一个赛制和禁卡表相同、没有密码的公开房间，房间的其他规则由房主决定，卡组自动准备。暂时没有合适的房间时，会自己开一个公开房间等人来，同时继续找。
  - **房间密码**：创建时勾选"设置房间密码"，会随机生成 6 位数字，加入和观战都要输入；大厅里上锁的房间写着"需要密码"。
  - **保存对局**：设置 → 联机 →"联机自动保存对局到云端"（默认开）。双方都开着时，下完的对局会存到服务器上，用来训练 AI：只有种子、双方卡组和每一步，没有名字和聊天。有一方关掉就不存，房间里会写明这局存不存。
- **不用服务器（P2P）**：
  - **房间号**：一方创建房间，把 6 位房间号发给对方。双方借用公共的免费服务（Nostr、MQTT、BitTorrent）找到对方，然后用 WebRTC 直连。
  - **手动连接**：房间号连不上时，双方互相发送连接码（`SVE1-O-…` / `SVE1-A-…`）。
  - **连不上时**：可以在设置里填自己的 TURN 中转；"检测网络"会显示这台电脑的网络情况。
- **版本**：两边的联机协议、卡牌（定义和实现状态）和规则代码的指纹都相同才能开始，联机界面会显示是否相同；版本号本身不比。规则代码的指纹只算会影响对局的部分：代码的注释和排版、卡面文本、中文和英文卡名、只决定玩家看到什么的代码都不算。房主选的禁卡表，对方也要有同样的一张（没有或不一样时，对方不能准备）。各自 `public/` 里的资源（卡图、音效、背景、字体、`theme.css`）、设置、界面语言、卡组都不用一样。同一版本的电脑版和安卓版可以互相联机；设置页最下面和联机界面都显示版本号，连不上时先确认双方的版本一样。
- **对局**：双方各自运行同一局，只同步每一步的回答。断线后可以重连，接着打。
  - **悔棋**：房主在规则里勾选"允许悔棋"（使用服务器时在创建房间之前，也可以在房间里改）。对局中在侧边栏"调试"里点"撤销我的上一个回答"：你上一个回答之后对方还没操作过，两边就一起退回到那一步；对方操作过就不能撤销。观战者也跟着退。
  - 联机时种子和"保存复现包"在对局结束后才显示（有了它们，改过的程序能推算出牌堆顺序）。
  - **回合时间限制**：房主在规则里勾选"回合时间限制"，填秒数（默认 900 秒，可填 10–3600）。每位玩家每轮有这么多秒：自己的回合，加上之后对手回合里自己回答快速等的时间；每到自己的回合重新计时。牌桌中间显示剩余时间，最后 30 秒变红；超时后程序自动结束回合。
  - **总时间限制**：房主在规则里勾选"总时间限制"，填分钟数（默认 30 分钟，可填 1–600）。每位玩家整局一共有这么多时间：第一回合之前自己的选择、自己的回合，加上对手回合里自己回答快速等的时间；用掉的不会补回。双方的剩余时间显示在各自的玩家面板上，最后 1 分钟变红；时间用完直接输掉这局，相当于认输。可以和回合时间限制一起用。
  - **快速时点**：每个快速时点都由那位玩家自己的程序回答，对手看不出你手里有没有快速。侧边栏"调试"最上面有两个选项（默认关）："假快速时点"：没有能用的快速时也停 1 秒左右，像在考虑；"关闭快速时点"：所有快速时点都自动"不发动"，看起来像手里没有快速。
  - **聊天提醒**：设置 → 联机 →"联机聊天提醒"（默认关）。打开后，对手或观战者发了聊天消息时，屏幕上方会闪一下"有人发了一条聊天消息"；自己发的不提醒。
  - **快捷聊天**：牌桌右上角"显示侧边栏"左边的"快捷聊天"，选一句发出去：所有人的屏幕上都会闪一下"xxx发送了：你好。"（各自的界面语言），聊天里也有这一句，发送者的主战者会说这句话（见"自定义资源"的声音）。侧边栏"调试"最上面的"屏蔽快捷聊天"（默认关）：任何一方打开，双方都不能用。和 AI 对局时也能用（只有提示和声音）。
  - **整理手牌**：牌桌右上角"快捷聊天"左边的"整理手牌"（手机上写"整理"：横着拿在"认输"左边，竖着拿在下面的按钮栏），点一下按消费从低到高排列，再点一下随机打散；和 Bot 对局时也有。只改你屏幕上的顺序，不影响对局。联机时对手和观战者只知道你动过手牌：他们屏幕上你的牌背会洗一下，换到各自随机的位置，你的真实顺序不会发给任何人。
- **观战**：知道房间号的人点"观战"进房间看对局。P2P 的房间最多 2 人；用服务器时由服务器决定（默认 10 人）。
  - 只能看双方都看得到的信息（看不到手牌），可以换边；不能操作，也不能发言（能看到聊天）。
  - 使用服务器时，房主可以在规则里允许观战者看到手牌（观战者在"调试"里打开"显示所有背面的卡"）和发言。
  - 对局中途进来的马上追上进度；断线后自动重连。
  - 只有用房间号连接时才能观战（手动连接不行）。

### 录像和复现包

- **录像**：对局结束后点"保存录像"，存在 `packages/gui/replays/`（不进仓库）；主菜单"观看录像"播放。
- **复现包**：调试页"保存复现包"，里面是种子、双方卡组和全部回答，能逐字节重现一局，报告问题时附上它。开局页"高级"里可以载入。

### 发行版

有 PC 版和安卓版两种。

- **版本号**：`packages/gui/package.json` 的 `version`，PC 版和安卓版都用它，发新版前先改。
  - 安卓的 versionCode 按版本号算（0.1.2 → 102，0.2.0 → 200）。每次都比上一次大，才能直接覆盖安装，并保留数据。
- **PC 版**：`npm run release:pc -- --zip`
  - 在仓库旁边生成 `SVEN-<版本>-pc/` 文件夹和两个 zip：
    - `SVEN-<版本>-pc.zip`：只有程序，不带 `online-server.ini` 和 `public/` 里的文件。
    - `SVEN-<版本>-pc-private.zip`：整个文件夹，带着 `online-server.ini` 和卡牌文本（`public/text/`），不带别的资源；加了 `--public` 才有那些资源。
  - 文件夹已经存在时不会覆盖：换一个 `--out <文件夹>`，或者先删掉旧的。
  - 里面有：
    - 程序（`app/`）；
    - 本机服务器（`server.mjs`，双击 `start.bat` 或运行 `node server.mjs`）；
    - 示例卡组、空的 `replays/` 和 `public/` 文件夹结构；
    - 三语的 `README.txt`，以及写着版本、提交和引擎指纹的 `VERSION.txt`。
  - `--public <文件夹>`：把这个文件夹里的资源一起放进 `public/`（默认不放）。
  - 仓库根目录有服务器配置 `online-server.ini` 时，文件夹和私用的 zip 里带着它。程序本身不编进服务器配置，只读旁边的这个文件。
  - 需要 Node.js 20 以上。
  - **更新**：设置页最下面的"检查版本更新"，只有 PC 版有。
    - 检查：先问 GitHub（API，或者 `releases/latest` 的跳转）；都连不上时，再问几个中国常用的免费镜像，只读版本号。
    - 有新版本时弹窗，点"更新"：
      - 只从 GitHub 下载 `SVEN-<版本>-pc.zip`，核对大小、SHA-256 和包里 `VERSION.txt` 写的版本；
      - 换掉程序（`app/`、`server.mjs`、`start.bat`、`README.txt`、`VERSION.txt`、`decks/samples/`），在同一个窗口、同一个端口重启，网页自己刷新；
      - 玩家的文件不动，旧程序放在 `update/previous/`。
    - 电脑设了代理（`HTTPS_PROXY`，或者 VPN 软件设的系统代理）时走代理。
    - 发布新版：在 GitHub 建一个正式的 release（不是 pre-release），tag 写 `v<版本>`，附上 `SVEN-<版本>-pc.zip`，文件名不能改。
  - **设置文件 `settings.ini`**：第一次启动时在这个文件夹里生成（带着浏览器里原有的设置）。
    - 里面是设置页的各项（语言、界面透明度、音量、快速提示、TURN 中转）和调试页的几项（动画、Bot 速度、手动选择卡片位置、手动调试），每项上面有三语的说明。
    - 文件优先：启动时读取，缺少的项和写错的值用默认值；在游戏里改的设置会写回文件，只改那一项，其他的行和注释保留。
    - 在游戏关着时改，或者改完后刷新页面。设置跟着文件夹走，换端口、换浏览器也不会丢；从旧版更新时保留它。
- **安卓版**：`npm run android:apk -- --release --public <资源文件夹> --out <APK 路径>`（选项见"安卓版"）。
  - 每次都要用同一个密钥签名（默认是仓库旁边的 `SVE-signing/`），换了密钥就不能覆盖安装。
  - 仓库根目录有服务器配置 `online-server.ini` 时，App 带着这个服务器。
- **联机**：双方的引擎指纹一样才能对局（`VERSION.txt` 和联机界面里都能看到）。
  - 改了 `packages/core/` 或 `packages/gui/src/engine/` 的代码，或者卡牌数据里规则用到的部分（编号、卡名、消费、攻防、类型、职业、种族、印刷版本……），指纹就会变，大家都要换新版。
  - 联机协议（`packages/gui/src/net/` 的 `PROTOCOL`）变了也一样；只改了界面的版本可以和旧版互相联机。
  - 指纹不变的：只改注释或排版；只改卡面文本、中文或英文卡名；只改构建卡牌数据的代码（`packages/core/src/data/` 里的 `fixes.ts` 等）、`packages/core/src/testing/`、`src/engine/client.ts`，或者只决定玩家看到什么的代码（玩家视角、按视角隐藏的事件）（怎么算见 `packages/gui/fingerprint.ts`）。

### 安卓版

- **构建**：装好 Android Studio 后运行 `npm run android:apk`，得到调试版 APK `packages/gui/android/app/build/outputs/apk/debug/app-debug.apk`。
  - 脚本使用 Android Studio 自带的 JDK（`JAVA_HOME` 可改）；SDK 默认在 `%LOCALAPPDATA%\Android\Sdk`（`ANDROID_HOME` 可改）。
  - 第一次构建会自动下载 Gradle 和需要的 SDK。
- **发行版**：`npm run android:apk -- --release --public <资源文件夹> --out <APK 路径>`
  - `--release`：用发行版密钥签名。
    - 密钥写在仓库外的一个 properties 文件里：`storeFile`（相对这个文件）、`storePassword`、`keyAlias`、`keyPassword`。
    - 用 `--signing <文件>` 指定，默认是仓库旁边的 `SVE-signing/keystore.properties`。
  - `--public <文件夹>`：把这个文件夹里的资源打包进 App（手机上同名的文件优先）。
  - `--out <文件>`：打好后把 APK 拷到那里。
  - 版本号和 versionCode 见"发行版"。
- **手机上的文件**：都在 `Android/data/local.sve.next/files/` 下。
  - `public/`：资源，用数据线拷进去，或者在设置页导入 zip：
    - zip 里有 `public` 文件夹（例如把电脑版整理好的 `public` 文件夹直接压缩）时，整个文件夹原样导入，外面套几层文件夹都行；
    - 没有时，导入 `images/`、`audio/`、`textures/`、`fonts/`、`text/` 和 `theme.css`（外面可以套一层文件夹）；
    - 读不出来的文件会列出来，其余照常导入。
  - `decks/`、`replays/`：卡组和录像；
  - `exports/`：导出的文件，导出后会弹出分享菜单。
- **要求**：安卓 7 以上，系统 WebView 103 以上；更旧时显示一个说明页。
- **小屏排版**：
  - 横着拿：牌桌占满屏幕，左栏是卡牌详情（点"日志"换成日志），右栏是双方玩家、按钮和提示；自己的手牌收在右下角，点一下展开成底部一排大卡再出牌，点别处收回；
  - 竖着拿：从上到下是菜单栏、卡牌详情、双方玩家和回合提示、牌桌（场地占满宽度，手牌在下面）、按钮栏；点"日志"，日志从卡牌详情下面盖住牌桌，拖它的下边改变高度；
  - 设置页的"屏幕设置"：自动（跟着手机转，手机锁定了方向时不转）、横屏、竖屏；平板始终横屏；
  - 长按卡牌看详情；
  - 组卡，竖着拿：上面是卡组，下面是卡池，中间的横条可以拖动；点卡池的卡加入一张，点卡组的卡移出一张（可以撤销）；
  - 组卡，横着拿：左边是卡池，右边是卡组列表，用 −、＋ 增减，点卡名看详情；
  - 组卡时主战者按钮在右上角（双职业有两个）；点卡组名或"…"打开卡组菜单：改名、赛制和禁卡表、排序、文本编辑、卡组文件、卡组码；
  - 返回键先关掉打开的东西。
- **平板**：屏幕够大时用电脑版的排版，按手指操作：点一下卡组里的卡移除一张，长按卡牌看详情，用手指把卡拖到场上使用。

### iOS 版

- **构建**：`npm run ios:ipa`，得到不签名的 IPA `SVEN-<版本>-ios.ipa`（在仓库旁边；`--out <文件>` 可改，`--public <文件夹>` 和安卓版一样把资源打包进 App）。
  - Xcode 只能在 Mac 上运行：在别的系统上，这个命令只做到网页部分和 Capacitor 的拷贝（`packages/gui/ios/`）。
  - 没有 Mac 时可采用 GitHub 的工作流：仓库页面 › Actions › "iOS IPA" › Run workflow，跑完后在这次运行的 Artifacts 里下载 `SVEN-ios`（里面就是 IPA）。
- **安装**：IPA 没有签名，用自己的 Apple ID 签名安装（例如 AltStore、Sideloadly）。
- **设备上的文件**：在"文件"App 的"我的 iPhone（iPad）› SVE NEXT"里：`public/`（资源：用"文件"App 拷进去，或者在设置页导入 zip）、`decks/`、`replays/`、`exports/`。
- **要求**：iOS / iPadOS 16.4 以上。全屏，屏幕常亮；iPhone 横屏、竖屏都能玩（设置页的"屏幕设置"，见"安卓版"）；iPad 横屏，用宽屏排版、手指操作（见"安卓版"的平板）。
- 和同一版本的电脑版、安卓版可以互相联机。
- 联机服务器的配置不在 IPA 里：在设置 → 联机 →"修改服务器配置"里粘贴。

### 在代码里使用 Core

```ts
import { createEngine } from "@sve/core";
import { ALL_CARDS, ALL_SCRIPTS } from "@sve/core/sets";

const engine = createEngine({ cards: ALL_CARDS, scripts: ALL_SCRIPTS });
const game = engine.newGame({
  seed: 42,
  players: [deckA, deckB], // { leader?, main: 印刷编号[], evolve: 印刷编号[] }
  config: { deckRestrictions: false },
});
while (game.decision) game.act(chooseAnswer(game.decision));
```

引擎是确定的：种子、卡组和每一步的回答都相同，就得到完全相同的一局。

---

<a id="english"></a>

## English

An unofficial rules engine, AI and client for the *Shadowverse: Evolve* trading card game. The engine applies the rules, so you can play against the AI, play online, build decks and watch replays, on PC, Android and other platforms. It is meant for personal study and testing only.

### What's inside

- **Core (the rules engine, `@sve/core`)**
  - Plain TypeScript and deterministic. It runs headless, with no dependency on a UI or on files.
  - It implements the Comprehensive Rules (v1.26.1) clause by clause, and every rules decision cites its clause number.
  - It supports 3,686 card definitions from 57 sets, 7,573 printings in all; alternate arts share one definition (those printed with a name of their own too).
- **Bot (`@sve/bot`)**: four levels in the interface, on the Core's public API only:
  - Bot-Easy: greedy. For each decision it simulates every candidate answer and picks the best-scoring result.
  - Bot-Medium: plans its whole turn, then plays out the opponent's next turn. It uses only what its player can see. Before planning it looks for a sure lethal: one that wins in several samples of the opponent's hand and the deck order, whatever the opponent answers.
  - Bot-Medium v2: fair like Bot-Medium, but it looks two turns ahead (its turn, the opponent's, its next one), takes 3 samples of the opponent's hand and the deck order each time it plans, and searches wider. Stronger than Bot-Medium, weaker than Bot-Hard, slower to think (in the phone apps: one turn ahead and one sample, though still a wider search than Bot-Medium).
  - Bot-Hard: plans the same way (lethal first too), but reads the whole game directly through the engine (the opponent's hand, both decks in order). It also looks further: each way to play its turn is followed through the opponent's turn and its own next turn before they are compared (on phones only through the opponent's turn, to think faster).
  - Bot-Medium, Bot-Medium v2 and Bot-Hard carry fixes made from reviews of their games: the evaluation counts play points (the maximum and those left unused) and the lethal the opponent can be seen to have next turn, they play Quick cards in the opponent's end phase too, they rarely play a Fanfare for nothing when its condition isn't met, and they mulligan by playing out the next few turns both ways. In `npm run bot:arena` this version is medium-next, medium-v2 and hard-next; medium and hard are Bot-Medium and Bot-Hard before these fixes (hard-next also searches wider).
  - On a computer, Bot-Medium, Bot-Medium v2 and Bot-Hard plan their own turn by whole actions (an action with every choice it brings is one step), so lines that take many steps come up more easily, and they think a little longer. Bot-Hard also searches the opponent's next turn and its own turn after that this way, and thinks a little longer than before (still faster than Bot-Medium v2). In `npm run bot:arena` they are medium-next-macro, medium-v2-macro and hard-next-macro-in. The phone apps still play medium-next, medium-v2 and hard-next for now.
  - A trial medium-beta (Bot-Medium before these fixes, with a mulligan by the cost curve and the leader's defense valued on a curve, fair) is only in `npm run bot:arena`.
- **GUI (`@sve/gui`)**: a web interface (Vite + React). The engine and the bots run in a Web Worker.
  - A table laid out on the playmat picture, played by clicking and dragging, with animations, arrows and sounds.
  - A deck builder with filters, alternate arts, formats and restriction lists, and deck codes.
  - Replays, bug report files that replay a game exactly, undo and rewind, and manual debugging.
  - Online play: peer to peer (no server needed), or through an online server of your own (`@sve/server`).
  - The interface and the card text can each be English, Chinese, Japanese or Traditional Chinese (converted from the Chinese with OpenCC's dictionaries).
  - Pictures, sounds and fonts can be replaced with your own files (see "Custom resources"); which printing a token shows in games is chosen in the settings ("Token art").
- **Android app**: the same interface in the Android WebView (Capacitor), played with the phone held sideways or upright (the settings' "Screen": Auto / Landscape / Portrait).

### Disclaimer

- This is an unofficial fan project. It is not affiliated with Cygames, Bushiroad or any other rights holder, and it is not for commercial use.
- The repository contains **no card images, card texts, official artwork or sounds**.
- To see card images and the like, put your own pictures in `packages/gui/public/` (see "Custom resources").

### Requirements

- Node.js 24.x and npm (the repository uses npm workspaces).
- The end-to-end tests use the Chrome installed on the machine; Playwright downloads no browser.
- Building the Android APK needs Android Studio, which brings its own JDK and SDK.

### Getting started

```bash
npm install
npm run dev:gui
```

- `npm run dev:gui` starts the dev server and opens http://localhost:5173.
- The page opens on the main menu. The engine loads in the background for a few seconds; "Play vs AI" becomes available when it is ready.
- The dev server listens on this machine only and reloads the page when the interface code changes. If the port is taken it uses the next one; set `SVE_GUI_PORT` to choose it.

### Commands

Run these at the repository root:

| Command | What it does |
|---|---|
| `npm run dev:gui` | Start the GUI dev server and open the browser |
| `npm run build:gui` | Production build of the GUI (`packages/gui/dist/`); view it with `npm run preview -w @sve/gui` |
| `npm test` | All unit tests (Vitest: Core, Bot, GUI, tools) |
| `npm run typecheck` | Type-check sources, tests and tools |
| `npm run test:gui` | The GUI's end-to-end tests (Playwright) |
| `npm run android:apk` | Build the Android APK (see "Android app") |
| `npm run ios:ipa` | Build the iOS IPA (see "iOS app"; on a Mac) |
| `npm run release:pc -- --zip` | Build the PC release (see "Releases") |
| `npm run release:server` | Build the online server's package |
| `npm run card -- <card number>` | Show a card: its text in each language, Japanese traits, related cards, official Q&A, script status |
| `npm run qa -- <word> [word ...]` | Search the official Q&A (in Japanese, only when the resources have it): the ones with every word, and the cards they are on. Chinese game words, and card names in Chinese or English, are looked for in Japanese; `"a\|b"` is either; `--all` shows all of them. Like the card lookup, it needs this machine's card files |
| `npm run bench` | Benchmarks: random games, copying and sampling a game, the bot's time per decision |
| `npm run bot:arena -- [games] [A] [B]` | Bots against each other (easy / medium / hard, the computer interface's medium-next-macro / medium-v2-macro / hard-next-macro-in (Bot-Hard was hard-next-macro before), the presets they replaced, medium-next / medium-v2 / hard-next (the phone apps play these one turn ahead with smaller searches; here at full size), the trial medium-beta, and sve-fool / sve-good / sve-planner, imitations of SVE Simulator's three AIs used only as benchmarks): the sample decks, games in pairs with the seats swapped, going through every matchup of the decks; prints the score by pairs with a 95% interval, going first and second, the first player's win rate, game length, the score per deck and thinking time. `--decks sd01,sd02` picks decks (`train` / `holdout` / `legal`: the deck sets of `tools/rl/decksets.json`, checked against the standard format and its restriction list), `--mirror` gives both players the same deck, `--workers 8` plays on several processes, `--seed` another series of games, `--independent` a seed per game, `--range a-b` only part of the series, `--out folder` keeps every game (replayable records, `games.jsonl.gz`) and the report, `--replays N` saves the first N games as replays the GUI opens. `medium:identity` (the hand-written evaluation passed in from outside: plays exactly as medium) and `medium:negated` (the evaluation turned round: should lose nearly every game) check the evaluation interface |
| `npm run rl:verify -- folder` | Replays the games `bot:arena --out` kept: is every input legal, does each game end as recorded |
| `npm run release:train -- --zip` | Builds the training kit for people who lend their computers |
| `npm run rl:ingest -- folder` | Takes the games in training kits: checks them and adds them to the dataset |
| `npm run rl:coverage -- folder` | How many answers a bot really compares at each kind of decision, in the games `bot:arena --out` kept: replays each game and, at every decision, sets the legal answers the engine lists against the answers a planner bot would compare. Decision types with several legal answers where only one is compared (blind spots) come first; those blind on purpose are marked with the reason. `--games N` takes the first N |
| `npm run rl:behaviour -- folder` | Behaviour counts in the games `bot:arena --out` kept: Ward followers entering engaged in their own turn, quick windows with something to play and the Quick plays made, evolution and super-evolution points left at the end of a game for the first and the second player, turns ended with a playable follower in hand. For comparing two versions of a bot (win rates between bots that share a blind spot can't show it). `--games N` takes the first N |
| `npm run rl:lethal -- folder` | Missed lethal in the games `bot:arena --out` kept: replays each game and, at each main phase decision of the player whose turn it is, looks hard for a sure lethal (it wins in 6 fair samples, whatever the opponent answers); one found in a turn the player didn't win is a miss. Prints the games with a miss and those the player who missed it lost. Slow (seconds a game): `--games N` takes the first N, `--workers N` uses N processes |
| `npm run bench:throughput -- [random\|easy\|medium\|hard]` | How many games the whole computer plays in a minute: several processes start together (`--workers N`, default: CPU threads), each plays for `--seconds` |
| `npm run build:cards` | Rebuild `packages/core/data/*.json` from the scraped card data (the `assets/` folder next to the repository; a pre-release set from its official Japanese card list next to the repository (listed in `packages/core/src/data/preview.ts`; none at the moment); a community-made set from its list in `packages/core/src/data/custom.ts`) |
| `npm run scripts:index` | Regenerate the card script registries (`packages/core/src/script/<set>/index.ts`) after adding scripts |
| `npm run cards:status` | Write each card's implementation and test status (to `docs/card-status*.md`) |
| `npm run rules:clauses` | Extract the clause table `tools/data/cr-clauses.json` from the Comprehensive Rules PDF (the `rules/` folder next to the repository); `-- --lang ja` extracts the Japanese edition's `tools/data/cr-clauses-ja.json` (clauses the Japanese rules have first are cited as "CR JP number" in the code) |
| `npm run rules:index` | Write the "clause → code / tests" index (to `docs/rules-index.md`) |

Environment variables:

| Variable | What it does |
|---|---|
| `SVE_ASSETS_DIR` | The local assets folder (card images, `Misc/`); by default `assets/` next to the repository |
| `SVE_GUI_PORT` | The dev server's port (5173 by default) |
| `SVE_E2E_PORT` | The end-to-end tests' port (5199 by default) |
| `SVE_E2E_CHANNEL` | The browser for the end-to-end tests: `chrome` by default, or `msedge` |
| `SVE_E2E_HEADED=1` | Show the browser window during the end-to-end tests |
| `SVE_MONKEY_GAMES=18` | Play more games at random in the end-to-end tests |
| `SVE_E2E_ONLINE=1` | Also test online play through the public relays (needs the internet) |
| `BOT_GAMES=200` | The bot's long test run (`npx vitest run packages/bot`) |

### Layout

```
packages/
  core/                 the rules engine (@sve/core)
    src/
      model/            data types: game state, card definitions, decisions and answers
      data/             card JSON → card definitions (normalizing, merging alternate arts, the card database)
      engine/           the engine: flow/ (turn structure), abilities/, actions/ (chapter 5 actions),
                        state/ (zones, values), effects/ (the API for card scripts), runtime/
      script/           card scripts: script/<set>/<card>.ts, one file per card definition
      events/ view/     events for the outside; hiding what a player can't see
      sets/             each set's card data and script registry
      testing/          test tools (game scripts, random agents, invariant checks)
    data/               card data (<set>.json and <set>_<language>.json, generated by build:cards)
    test/               rules tests, card tests, whole-game tests
  bot/                  the bot (@sve/bot), on the Core's public API only
  server/               the online server (@sve/server): messages passed by room code, keys, limits; scripts/: the install script and the package
  gui/                  the interface (@sve/gui)
    index.html
    vite.config.ts
    host/               the local service (Node, a Vite plugin): /api/* for card images, custom resources, decks, replays
    src/
      app/              main menu, settings, app state, card catalog
      engine/           the background thread (engine and bots), the message protocol
      game/             the game screen: table, animations, cards, decision window, log, debug
      decks/            deck builder, deck file format, deck codes, text editor
      formats/          formats and restriction lists
      net/ online/      online play
      replays/          replays
      resources/        finding custom resources, the theme, sounds
      host/             file access: the local service on a computer, the phone's files on Android
      i18n/             interface text (English, Chinese, Japanese; Traditional Chinese converted from the Chinese)
      styles/           built-in style
    public/             your own resources
    decks/samples/      sample decks
    replays/            saved replays
    restrictions/       restriction lists, one file each (format in its README.md)
    android/            the Android project (Capacitor)
    ios/                the iOS project (Capacitor, Xcode)
    scripts/            building the Android APK, generating the sample decks
    test/               unit tests (run by npm test)
    tests/e2e/          end-to-end tests (Playwright)
tools/                  building card data, card lookup, rules clauses and citation checks, card status, benchmarks, bot matches and checks of recorded games (`rl/`: deck sets for training and testing, data jobs in `rl/jobs/`; `train/`: the training kit)
```

Dependencies go one way: `gui` → `bot` → `core`. The Core knows nothing about the interface or the bots.

### Custom resources

The game's look and sound can be replaced or extended with your own files, with no code change.

**Where things are looked for**, first found wins:
1. Your own files in `packages/gui/public/`.
2. The local assets folder: by default `assets/` next to the repository, or set `SVE_ASSETS_DIR`.
   - Card images are `<card>/<card>.webp`, and the back of a double-faced card is `<card>_back.webp`.
   - A community-made (DIY) set's card images, such as DIY01's, are in a folder named after the set next to `assets/`: `DIY01/DIY01-001.png`.
   - `Misc/` holds the playmat, card backs and other pictures (see the end of this section).
3. The built-in look (plain colors and text). There are no built-in sounds: without a file, nothing plays.

**Rules**:
- The file name without its extension must match exactly, case included.
  - Pictures can be `png`, `jpg`, `jpeg`, `webp`, `gif` or `avif`.
  - Sounds can be `mp3`, `ogg`, `wav` or `m4a`.
  - They are tried in that order, and only the first match is used.
- The interface reads the list of files once when it starts. After adding files, reload the page, with Ctrl+F5 if pictures are cached.
- Per-card resources are looked up by printing number first (e.g. `BP01-SL01`; each alternate art has its own), then by card definition number (e.g. `BP01-001`). One file for the base card serves all its alternate arts.
- A `Ⓢ` in a number (e.g. `BP03-LDⓈ01`) may also be a plain `S` in the file name (`BP03-LDS01.png`).

**Pictures** (paths under `public/`, extension left out)

| File | What it is |
|---|---|
| `images/cards/<number>` | A card image; the back of a double-faced card is `images/cards/<number>_back` |
| `images/cards/unknown` | Shown when a card image is missing (with the card name written on it) |
| `images/backs/default` | The main deck's card back (the deck, face-down cards, the opponent's hand) |
| `images/backs/evolve` | The evolve deck's card back (the main deck's back when missing) |
| `textures/board/field` | One side's playmat; the opponent's is the same picture turned 180°. Cards sit on the slots drawn on the original (1586×992), so a new picture must keep that size and those slots |
| `textures/menu/background_m` | The main menu's background (also settings and game setup) |
| `textures/menu/background_d` | The deck builder's background (the main menu's when missing) |
| `textures/menu/background_f` | The game screen's background |
| `textures/icons/<icon>` | Icons in card text (see below) |

Icon names: `fanfare`, `lastwords`, `act`, `evolve`, `engage`, `quick`, `q`, `ub`, `feed`, `ride`, `adv`, `cost00` … `cost10`, `costX`, `attack`, `defense`, `forestcraft`, `swordcraft`, `runecraft`, `dragoncraft`, `abysscraft`, `havencraft`.

**Sounds** (volume in the settings)

| File | When it plays |
|---|---|
| `audio/bgm/menu`, `audio/bgm/deck`, `audio/bgm/battle` | Music: main menu, deck builder, in a game. Loops, and fades between screens |
| `audio/sfx/<name>` | Sound effects, names below |
| `audio/cards/<number>-p` | When this card is played (any card) |
| `audio/cards/<number>-a` | When this follower attacks |
| `audio/cards/<number>-d` | When this follower is destroyed |
| `audio/cards/<number>-e` | When this follower evolves or super-evolves |
| `audio/cards/<number>-s<n>` | When an ability of this card is played, such as `BP02-001-s2`. `<n>` is the ability's place in the card's script, from 1, the evolve ability counted too |
| `audio/cards/<leader number>-start` | When this leader's player's turn starts |
| `audio/cards/<leader number>-hurt-s1`, `-hurt-s2`, `-hurt-s3` | When this leader takes 1 to 3 damage at once, in turn |
| `audio/cards/<leader number>-hurt-l1`, `-hurt-l2` | When this leader takes 4 or more damage at once, in turn. A single line for both can be named `-hurt` |
| `audio/cards/<leader number>-greet`, `-thank`, `-apologize`, `-applaud`, `-shock`, `-confuse`, `-taunt` | When this leader's player sends a quick chat line: "Hello.", "Thank you.", "Sorry...", "Awesome!", "What's going on?", "How puzzling...", "Victory will be mine!" in that order |

Sound effects (36):

| Name | When it plays |
|---|---|
| `draw` | Drawing |
| `search` | A card searched and revealed, or taken from a cemetery, is shown on the table as it goes into the hand, and so are cards of a hand revealed (the opponent's turn face up, yours shake) |
| `spell`, `follower`, `amulet` | Playing a spell, follower or amulet (`play` when missing) |
| `play` | The fallback for those three |
| `activated` | Playing an activated ability (not Evolve: that plays `evolve`) |
| `attack-select` | A follower declares an attack: its red arrow appears (`target` when missing) |
| `attack` | A follower's attack strikes (silent when the attack doesn't get to its combat) |
| `damage`, `leader-damage` | A follower or a leader takes damage (`damage` when the leader's is missing) |
| `destroy` | A card is destroyed |
| `evolve`, `super-evolve` | Evolving, super-evolving (`evolve` when the latter is missing) |
| `heal`, `heal-2`, `heal-3` | Healing 1; 2; 3 or more (`heal` when the latter are missing) |
| `buff` | Gaining attack or defense |
| `target`, `target-multi` | An effect selects a card, several cards (`target` when the latter is missing) |
| `token` | A token is created |
| `banish`, `banish-deck` | Banishing, banishing from a deck (`banish` when the latter is missing) |
| `discard` | Discarding |
| `bounce` | Returning to the hand |
| `counter`, `counter-down` | Putting, removing counters (`counter` when the latter is missing) |
| `shuffle` | Shuffling the deck |
| `dice` | Rolling a die (as the die tumbles in its window in the middle of the table; no window and no sound with "Turn off the dice animation" in the sidebar's Debug tab) |
| `turn`, `turn-opponent` | Your turn, the opponent's turn starts (`turn` when the latter is missing) |
| `quick` | The Quick announcement appears |
| `game-start` | The game starts |
| `win`, `lose` | Winning, losing |
| `click` | Clicking in the interface |

- A voice line replaces the matching effect: `-p` replaces `spell` / `follower` / `amulet`, `-a` replaces `attack-select` and `attack`, `-d` replaces `destroy`, `-e` replaces `evolve` / `super-evolve`, `-s<n>` replaces `activated`, `-hurt…` replaces `leader-damage`, `-start` replaces `turn` / `turn-opponent`. What follows (cards drawn, damage ...) sounds as usual.
- A file that is broken gives way to the next one: a voice line to the common effect, a finer effect to the one in brackets.
- An ability's line waits until the other lines have been said, and of a chain of abilities only the first is said. Some are said only once the ability has had its result: not, say, when there was no room on the field for the follower it summons.
- An evolved follower looks for its evolved card's number first, then the original card's. A double-faced evolved card with its back up has `_back` after its number (`BP08-003_back-e`).
- A leader's voices: everyone hears their own file for that leader. In Cross Craft, the leader in front in the game (usually leader 1).

**Card texts**
- `text/<set>_<language>.json` (such as `text/BP22_cn.json`; the languages are `en`, `cn`, `ja`): the cards' texts, in exactly the format of `packages/core/data/<set>_<language>.json`. Copy one and edit it.
- With such a file, that set's texts in that language all come from it: a card it doesn't list has no text in that language (another language's shows). Other sets and languages stay as they are. Card names aren't in it (they are in `packages/core/data/<set>.json`).
- Without one: the dev server uses this machine's `packages/core/data/<set>_<language>.json`; the releases and the phone apps have no card texts of their own (the PC release's `-private` zip has them in `public/text/`).
- Only what is shown: the rules, the bots and online play never read card texts, and in an online game each player sees their own. A file that can't be read is told, and this machine's texts show.
- They are read when the game starts (on a phone also with Reload in the settings). Traditional Chinese is converted from the `cn` texts.

**Fonts and style**
- `fonts/<any name>`: font files, referenced from `theme.css` with `@font-face`.
- `theme.css`: loaded after the built-in style, so it can override any color, size or font. Every element of the interface has a class starting with `sve-`. For example:

```css
:root {
  --sve-ui-alpha: 0.88;       /* opacity of panels, windows, buttons (1 = opaque) */
  --sve-area-alpha: 0.25;     /* the deck builder's card areas */
  --sve-background-dim: 0.2;  /* how much the background pictures are darkened (0 = not at all) */
  --sve-accent: #f0b429;      /* accent color */
  --sve-card-base: 96px;      /* card size outside the table */
  font-family: "My Font", sans-serif;
}
@font-face {
  font-family: "My Font";
  src: url("/fonts/MyFont.woff2") format("woff2");
}
```

### Decks

- **Deck files**: `packages/gui/decks/<name>.json`, also in sub-folders. `samples/` holds the sample decks.

```json
{ "format": "sve-deck", "version": 1, "name": "My deck", "leader": "SD01-LD01",
  "main": { "SD01-011": 3 }, "evolve": { "SD01-004": 2 }, "notes": "notes" }
```

  - Keys are printing numbers; any printing of an alternate art will do.
  - A Cross Craft deck has a `leader2` as well.
- **Deck builder**: "Build decks" on the main menu.
  - Click or drag a card to add it; right-click it or drag it back to the pool to remove it. "+1" and "−1" above the card panel on the left add or remove a copy of the card it shows.
  - "Edit as text" edits the deck as text, one card per line (e.g. `3 SD01-011`).
- **Deck codes**: "Deck code…" in the deck builder.
  - It turns a deck into one line of text (`SVE1-…`) to share; paste a code to import the deck.
  - It also imports deck codes of SVE Simulator (another simulator), finding the cards by name.
- **Formats and restriction lists**:
  - The formats are Standard, Cross Craft (Comprehensive Rules Appendix B-2) and Unlimited.
  - The restriction lists (Asia, English, Mainland China) are in `packages/gui/restrictions/`, one file each.
  - The deck builder only points out what a deck doesn't meet; a game can't start with such a deck.

### Online play

"Online play" on the main menu, two ways. Your name goes at the top: the other player, the spectators and the lobby see it, and the game shows it in the player's box.

- **Use the server**: when someone runs an online server and has given out its configuration, the online screen begins with "Use the server (its name)".
  - Choose the format, the restriction list and who goes first, then "Make a room", and send the 6-letter code to the other player, who types it in the same part and clicks "Join" or "Watch". The host can still change the rules in the room.
  - Every message goes through the server; a wrong code is said at once ("no room of that code"); the other player doesn't see your IP.
  - Configuration: Settings > Online > "Edit the server configuration" (the online screen has the button too): paste the text the server's owner gave you; "Test the connection" first if you like.
  - **Several servers**: the configuration can have several `[server]` parts, one per server. The lobby lists the rooms of all of them, each said to be on its own; before making a room you can pick "Make the room on" (the first one unless you pick another); a code typed in is looked for on every server.
  - **Lobby**: the public rooms ("xxx's room", the rules, waiting or playing, the spectators), joined or watched with a click. Untick "List the room in the lobby" before making a room to have it joined by its code only.
  - **Random match**: "Random match" in the server's part is a page of its own. Choose the format, the restriction list and a deck, press "Start random match", and the program goes at random to a public room without a password, of that format and restriction list, on any server configured; the room's other rules are its host's, and your deck is made ready by itself. When there is no such room, it makes a public room for someone to come to, and goes on looking.
  - **Room password**: tick "A password" before making a room: 6 random digits, asked of whoever joins or watches; the lobby marks such rooms "password".
  - **Keeping games**: Settings > Online > "Keep my online games on the server" (on by default). When both players have it on, a finished game is kept on the server to train the AI: the seed, both decks and every move, no names, no chat. One of them off: not kept; the room says which.
- **Without the server (P2P)**:
  - **Room code**: one player creates a room and sends the 6-letter code to the other. Both find each other through free public services (Nostr, MQTT, BitTorrent), then connect directly with WebRTC.
  - **Manual connection**: when a room code doesn't connect, the players exchange connection codes (`SVE1-O-…` / `SVE1-A-…`).
  - **If you can't connect**: set your own TURN relay in the settings; "Check the network" shows what this computer can reach.
- **Versions**: a game starts only when both programs have the same online protocol and the same fingerprints of the cards (definitions, implementation status) and of the rules code; the online screen says whether they do. The version number itself isn't compared. The rules code's fingerprint counts only what can change a game: comments and the code's layout, card texts, Chinese and English card names, and the code that only works out what a player is shown don't count. The restriction list the host chooses must be the same one in the other player's program (without it, or with another version of it, that player can't get ready). The resources in each one's `public/` (card pictures, sounds, backgrounds, fonts, `theme.css`), the settings, the interface language and the decks can all differ. The PC program and the Android app of one version play each other; the bottom of the settings page and the online screen show the version: when two can't connect, check that both have the same one.
- **The game**: each program runs the same game and only the answers are exchanged. After a lost connection, reconnect and play on.
  - **Taking back**: the host ticks "Allow taking back answers" in the rules (on the server, before making the room; it can be changed in the room too). In the game, "Undo my last answer" on the sidebar's Debug tab takes both programs back to before your last answer, while the other player hasn't answered since; after they have, it can't. Spectators follow.
  - Online, the seed and "Save a bug report file" are shown once the game is over (with them, a changed program could work out the decks' order).
  - **Turn time limit**: the host ticks "Turn time limit" in the rules and gives the seconds (900 by default, 10–3600). Each player has that many seconds for their turn plus their answers (Quick and the like) in the other player's turn after it, given again at the start of each of their turns. The middle of the table shows the time left, red in the last 30 seconds; out of time, the turn ends by itself.
  - **Total time limit**: the host ticks "Total time limit" in the rules and gives the minutes (30 by default, 1–600). Each player has that much time for the whole game: their decisions before the first turn, their turns and their answers (Quick and the like) in the other player's turns; time used is never given back. Both players' time left is on their panels, red in the last minute; out of time, they lose the game, as if they had conceded. It can be used together with the turn time limit.
  - **Quick windows**: each Quick window is answered by its player's own program, so the other player can't tell whether you have a Quick card. The sidebar's Debug tab begins with two options (off by default): "Fake Quick pauses": with nothing to play, the game still stops about a second, as if you were deciding; "Skip Quick windows": every Quick window is answered "no" for you, as if you had none.
  - **Chat notice**: Settings > Online > "Online chat notice" (off by default). With it on, "Someone sent a chat message" flashes at the top of the screen when the other player or a spectator writes in the chat; your own messages don't.
  - **Quick chat**: "Quick chat", left of "Show sidebar" at the top right of the table, sends one of seven lines: everyone's screen flashes "xxx sent: Hello." (in their own interface language), it is in the chat, and the sender's leader says it (see the sounds in "Custom resources"). "Block the quick chat" at the top of the sidebar's Debug tab (off by default) turns it off for both players when either turns it on. It works against the AI too (the notice and the voice only).
  - **Sort hand**: "Sort hand", left of "Quick chat" at the top right of the table ("Sort" on a phone: left of "Concede" held sideways, in the bar of buttons below held upright), puts your hand in order of cost, lowest first; pressed again, it shuffles it. It is there against a bot too. It only changes the order on your screen, nothing in the game. Online, the other player and the spectators only learn that you moved your cards: your backs shuffle on their screens, into random places of their own, and your real order is sent to nobody.
- **Watching**: anyone with the room code can click "Watch" to watch the room's games: 2 spectators a room at most without the server; with it, as many as the server says (10 by default).
  - Spectators see only what both players can see (no hands) and can swap sides; they can't play or chat (they read the chat).
  - On the server, the host's rules can let spectators see the hands (each turns on "Reveal all hidden cards" on the Debug tab) and write in the chat.
  - One who comes in the middle of a game catches up at once; a lost connection connects again by itself.
  - Watching needs a room code (not a manual connection).

### Replays and bug report files

- **Replays**: "Save replay" after a game stores it in `packages/gui/replays/` (not in the repository); "Watch replays" on the main menu plays it.
- **Bug report files**: "Save a bug report file" on the debug tab stores the seed, both decks and every answer, enough to replay the game exactly. Attach it when reporting a problem; "Advanced (testing)" on the game setup page loads it.

### Releases

Come in two kinds: for PCs and for Android.

- **Version**: the `version` in `packages/gui/package.json`, used by both. Change it before building a new release.
  - Android's versionCode comes from it (0.1.2 → 102, 0.2.0 → 200). It must grow every time for the new APK to install over the old one and keep the data.
- **PC**: `npm run release:pc -- --zip`
  - It writes a folder `SVEN-<version>-pc/` next to the repository, and two zips:
    - `SVEN-<version>-pc.zip`: the program only, without `online-server.ini` or the files in `public/`.
    - `SVEN-<version>-pc-private.zip`: the whole folder, with `online-server.ini` and the card texts (`public/text/`), no other resources unless `--public` adds them.
  - It never writes into an existing folder: pass another `--out <folder>`, or delete the old one first.
  - Inside:
    - the program (`app/`);
    - the local server (`server.mjs`: double-click `start.bat`, or run `node server.mjs`);
    - the sample decks, an empty `replays/`, and the `public/` folder structure;
    - `README.txt` in three languages, and `VERSION.txt` with the version, the commit and the engine fingerprint.
  - `--public <folder>`: copies that folder's resources into `public/` (none by default).
  - With the server configuration `online-server.ini` at the repository's root, the folder and the private zip have it. The program itself has no server built in; it reads this file beside it.
  - Requires Node.js 20 or newer.
  - **Updates**: "Check for updates" at the bottom of the settings, in the PC release only.
    - The check asks GitHub (its API, or the redirect of `releases/latest`); when neither answers, a few free mirrors much used in mainland China, for the version number only.
    - A newer version opens a window. "Update":
      - downloads `SVEN-<version>-pc.zip` from GitHub only, and checks its size, its SHA-256 and the version its `VERSION.txt` says;
      - replaces the program (`app/`, `server.mjs`, `start.bat`, `README.txt`, `VERSION.txt`, `decks/samples/`) and restarts in the same window on the same port, where the page reloads itself;
      - never touches the player's files, and keeps the old program in `update/previous/`.
    - With a proxy set on the computer (`HTTPS_PROXY`, or the system proxy a VPN program sets), it goes through it.
    - Publishing: a full GitHub release (not a pre-release) tagged `v<version>`, with `SVEN-<version>-pc.zip` attached under exactly that name.
  - **Settings file `settings.ini`**: written into the folder at the first start (with the settings the browser had).
    - It holds the settings page's settings (languages, interface transparency, volumes, the Quick pause, the TURN relay) and a few of the debug panel's (animations, bot speed, choosing card spots by hand, manual debugging), each with a comment in three languages.
    - The file comes first: it is read at the start (a missing key or a wrong value: the default), and a setting changed in the game is written back to it, that key only; other lines and comments stay.
    - Edit it while the game is closed, or reload the page after saving. The settings go with the folder, so another port or browser doesn't lose them; keep the file when updating from an older version.
- **Android**: `npm run android:apk -- --release --public <resource folder> --out <APK path>` (options under "Android app").
  - Always sign with the same key (by default `SVE-signing/` next to the repository). With another key, the APK can't be installed over the old one.
  - With the server configuration `online-server.ini` at the repository's root, the app has that server.
- **Online play**: both sides need the same engine fingerprint (shown in `VERSION.txt` and in the online screen).
  - Changing code in `packages/core/` or `packages/gui/src/engine/`, or what the rules read of the card data (numbers, card names, costs, attack and defense, types, classes, traits, printings ...), changes it, and everyone needs the new release.
  - So does a new online protocol (`PROTOCOL` in `packages/gui/src/net/`); a release that only changes the interface plays with the older one.
  - It stays the same when only comments or layout change; only card texts or Chinese and English card names; only the code that builds the card data (`fixes.ts` and the others in `packages/core/src/data/`), `packages/core/src/testing/`, `src/engine/client.ts`, or the code that only works out what a player is shown (the player view, the events as each player is told them) (how it is made: `packages/gui/fingerprint.ts`).

### Android app

- **Build**: with Android Studio installed, `npm run android:apk` makes a debug APK at `packages/gui/android/app/build/outputs/apk/debug/app-debug.apk`.
  - The script uses Android Studio's JDK (or `JAVA_HOME`), and the SDK in `%LOCALAPPDATA%\Android\Sdk` (or `ANDROID_HOME`).
  - The first build downloads Gradle and the SDK parts it needs.
- **Release**: `npm run android:apk -- --release --public <resource folder> --out <APK path>`
  - `--release`: signs with the release key.
    - The key is described in a properties file kept outside the repository: `storeFile` (relative to that file), `storePassword`, `keyAlias`, `keyPassword`.
    - Pass it with `--signing <file>`; by default it is `SVE-signing/keystore.properties` next to the repository.
  - `--public <folder>`: builds that folder's resources into the app (files on the phone with the same name win).
  - `--out <file>`: copies the APK there.
  - The version and versionCode: see "Releases".
- **Files on the phone**: all under `Android/data/local.sve.next/files/`.
  - `public/`: resources, copied over USB or imported from a zip in the settings:
    - a zip with a `public` folder (the PC release's `public` folder zipped as it is, say) goes in whole, under however many folders;
    - otherwise its `images/`, `audio/`, `textures/`, `fonts/`, `text/` and `theme.css` go in (in one folder or none);
    - a file that can't be read is listed, and the others go in.
  - `decks/`, `replays/`: decks and replays.
  - `exports/`: exported files, handed to the share menu.
- **Requirements**: Android 7 or later, with a system WebView of version 103 or later. An older WebView shows a page that says so.
- **Small screens**:
  - Held sideways: the table takes the whole screen, the card panel on the left ("Log" puts the log in its place), the players, the buttons and the prompt on the right; your hand is folded in the bottom right corner, and a tap spreads it into a row of large cards along the bottom to play from (a tap elsewhere folds it).
  - Held upright: from the top, a bar with the menu, the card panel, the players with the turn between them, the table (its mats as wide as the screen, your hand under them) and a bar of buttons. "Log" brings the log down over the table, under the card panel; drag its lower edge to change its height.
  - The settings' "Screen": Auto (turns with the phone, unless its rotation is locked), Landscape or Portrait. A tablet stays sideways.
  - Hold a card to read it.
  - The deck builder held upright: the deck above, the card pool below, with a bar between them to drag. A tap on a card of the pool adds it, a tap on one of the deck takes a copy out (which can be undone).
  - The deck builder held sideways: the card pool on the left, the deck as a list on the right, with − and ＋ for one copy fewer or more; a tap on a name reads the card.
  - The leader has a button at the top right of the deck builder (two in Cross Craft). The deck's name or "…" opens its menu: name, format and restriction list, sorting, edit as text, deck files, deck code.
  - The back button first closes whatever is open.
- **Tablets**: a big enough screen keeps the PC layout, used with fingers: tap a deck's card to take it out, hold a card to read it, drag a card onto the field with a finger.

### iOS app

- **Build**: `npm run ios:ipa` makes an unsigned IPA, `SVEN-<version>-ios.ipa` next to the repository (`--out <file>` changes it; `--public <folder>` builds resources into the app, as for Android).
  - Xcode runs only on a Mac: elsewhere the command does the web part and Capacitor's copy (`packages/gui/ios/`) only.
  - Without a Mac, one can use the GitHub workflow: the repository's Actions > "iOS IPA" > Run workflow, then download the artifact `SVEN-ios` (the IPA) from the run.
- **Install**: the IPA isn't signed; sign and install it with your own Apple ID (e.g. AltStore, Sideloadly).
- **Files on the device**: in the Files app, On My iPhone (iPad) > SVE NEXT: `public/` (resources: copied with the Files app, or a zip imported in the settings), `decks/`, `replays/`, `exports/`.
- **Requirements**: iOS / iPadOS 16.4 or later. Played on the whole screen, which stays on; an iPhone is held sideways or upright (the settings' "Screen", see "Android app"); an iPad is held sideways, with the wide layout used with fingers (see the tablets under "Android app").
- It plays online with the PC program and the Android app of the same version.
- The online server's configuration isn't in the IPA: paste it in Settings > Online > "Edit the server configuration".

### Using the Core in code

```ts
import { createEngine } from "@sve/core";
import { ALL_CARDS, ALL_SCRIPTS } from "@sve/core/sets";

const engine = createEngine({ cards: ALL_CARDS, scripts: ALL_SCRIPTS });
const game = engine.newGame({
  seed: 42,
  players: [deckA, deckB], // { leader?, main: printing numbers[], evolve: printing numbers[] }
  config: { deckRestrictions: false },
});
while (game.decision) game.act(chooseAnswer(game.decision));
```

The engine is deterministic: the same seed, decks and answers give exactly the same game.
