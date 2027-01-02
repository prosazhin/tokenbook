import type { HelpMessages } from '../i18n-help.ts';
const zh: HelpMessages = {
  title: '帮助',
  breadcrumbs: '当前位置',
  topicsLabel: '帮助主题',
  link: '帮助',
  openFull: '在帮助中打开',
  onThisPage: '在本页',
  topics: {
    start: {
      title: '入门',
      lead: '在项目目录中启动 Tokenbook 并选择令牌来源。',
      blocks: [
        {
          id: 'run',
          title: '首次运行',
          steps: [
            '运行 `npm install --prefix .tokenbook tokenbook`，保留应用现有的依赖。在下列命令中，用 `npx --prefix .tokenbook tokenbook` 替换 `npx tokenbook`。',
            '如果项目中还没有 `tokenbook.config.json`，请运行 `npx --prefix .tokenbook tokenbook init`。打开终端显示的网址，选择语言和令牌来源。添加 `--terminal` 可在终端完成设置。',
            '如果已有配置文件，请运行 `npx --prefix .tokenbook tokenbook dev` 并打开终端显示的网址。默认地址为 `http://localhost:3000`。',
          ],
        },
        {
          id: 'sources',
          title: '选择令牌来源',
          list: [
            '在初始令牌集中输入十六进制颜色，选择是否添加深色主题。如果看到“创建令牌集”按钮，请点击该按钮。',
            '在“项目文件”中选择找到的文件，或输入路径，例如 `design/*.json`。选择要从 `design/themes/` 添加的主题。点击“连接”。Tokenbook 会删除初始令牌集中未修改的文件。',
            '在“Figma 或 Tokens Studio”中检查文件列表，点击“写入文件”。如果单独保存了文件，请在“项目文件”中连接。',
            '在“代码中的样式”中输入目录并点击“查找值”。检查结果后，点击“创建令牌”将值写入 `tokens/extracted.json`。',
          ],
          related: {
            topic: 'tokens',
            block: 'import',
            label: '预览并写入导入文件',
          },
        },
        {
          id: 'folders',
          title: '项目文件',
          list: [
            '`tokenbook.config.json` 保存设置和文件路径。请填写相对于该文件所在目录的路径。',
            '`tokens/` 存放令牌源文件。初始项目的主题文件保存在 `tokens/themes/`。',
            '`rules/` 存放设计规范，`pages/` 存放 Markdown 页面，`tokenbook-changes/` 存放更新日志。',
          ],
        },
        {
          id: 'result',
          title: '查找令牌',
          text: [
            '按 `/`、Ctrl+K 或 ⌘K，输入名称、CSS 变量或值。颜色和尺寸还支持查找接近的值。',
            '用方向键选择结果，按 Enter 打开。也可以直接点击令牌打开卡片。',
            '在卡片中比较不同主题下的值并复制代码。按 ← 或 → 切换卡片，按 Esc 关闭。',
          ],
        },
        {
          id: 'edit',
          title: '发布更改',
          text: [
            '在 `dev` 模式下，编辑器会将更改写入项目文件。请在 Git 中检查更改。',
            '运行 `npx tokenbook build`，将 `tokenbook-static/` 中的内容上传到服务器。发布后的网站仅供查看。',
          ],
        },
      ],
    },
    tokens: {
      title: '令牌',
      lead: '在编辑器中创建令牌、连接 JSON 文件或从其他格式导入令牌。',
      blocks: [
        {
          id: 'manage',
          title: '创建、编辑或删除令牌',
          text: [
            '在令牌页面点击“创建令牌”。输入路径，例如 `space.card.gap`，选择类型和文件，设置值。',
            '打开卡片，点击“编辑”。未单独设置值的主题会使用基础值。',
            '重命名时，Tokenbook 会更新令牌和规则中的引用。请在项目代码中搜索旧名称。',
            '删除前请检查引用。如果 `legacyFill` 指向 `fill`，请先修改 `legacyFill` 的引用，并更新规则和页面。删除操作会移除基础文件和所有主题中的该令牌。',
          ],
        },
        {
          id: 'format',
          title: '令牌格式',
          text: [
            '使用符合 DTCG 2025.10 的 JSON。将值写入 `$value`，在每个令牌或整个分组上设置 `$type`。',
          ],
          code: '{\n  "color": {\n    "$type": "color",\n    "blue": {\n      "600": {\n        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }\n      }\n    }\n  }\n}',
        },
        {
          id: 'where',
          title: '连接 JSON 文件',
          text: [
            '在 `tokenbook.config.json` 的 `source` 中添加文件路径。`tokens/*.json` 仅匹配 `tokens/` 下的 JSON 文件，不包含子目录。',
            '在 `themes` 中单独指定各主题覆盖的值。运行 `npx tokenbook check` 检查结果。',
          ],
        },
        {
          id: 'refs',
          title: '引用其他令牌',
          text: [
            '将 `$value` 设为用花括号包裹的路径，例如 `{color.blue.600}`。深色主题中的颜色变化时，引用它的令牌也会更新。',
            '用 `$ref` 和 JSON Pointer 读取值中的字段。用 `$extends` 继承分组。要修改继承的值，请编辑源分组。',
          ],
        },
        {
          id: 'themes',
          title: '添加主题',
          text: [
            '使用与基础令牌集相同的路径，只填写当前主题中有变化的值。',
            '打开设置 → 外观 → 主题。点击“添加主题”，输入名称和文件路径并保存。在令牌卡片中比较各主题的值。',
          ],
        },
        {
          id: 'foreign',
          title: '格式兼容性',
          text: [
            'Tokenbook 能读取使用 `value` 和 `type` 的 Style Dictionary 文件，也支持 `#2563eb` 和 `16px` 等值。`check` 按 DTCG 标准验证，可能会标出这些条目。',
            '对于 `button-primary-hover` 这样的扁平键，在配置中添加 `"nameSeparator": "-"`。网站会按层级分组，保留原 CSS 变量名。',
          ],
        },
        {
          id: 'import',
          title: '导入令牌',
          steps: [
            '打开设置 → 导入。选择格式，上传文件或粘贴内容，然后点击“预览导入”。要直接从 Figma 导入，请点击“从 Figma 获取”。',
            '更改目录后点击“刷新预览”。检查将创建和跳过的文件。已有文件保持不变。',
            '保持“添加到项目”开启，将文件和主题写入配置。若只需单独保存副本，请选择新目录并关闭此选项。',
            '点击“写入文件”，检查结果和目标目录。',
          ],
        },
        {
          id: 'check',
          title: '检查更改',
          text: [
            '运行 `npx tokenbook check`，在报告中找到对应的文件和令牌。修正类型、值或引用后重新检查。',
            '推送前运行 `npx tokenbook build --check`，检查令牌和对比度，并在临时目录中试运行构建。现有的构建结果不会被覆盖。',
            '添加 `--strict` 后，令牌验证时只要出现警告，命令就会失败。',
          ],
        },
      ],
    },
    rules: {
      title: '规则',
      lead: '用规则说明不同场景下应该使用哪些令牌。',
      blocks: [
        {
          id: 'add',
          title: '添加一条规则',
          text: [
            '打开“设计规范”或“令牌”页面中的分区。点击“添加规则”，选择分区、分组或令牌，填写规则并保存。',
            '手动添加规则时，请在 `rules/` 中创建 Markdown 文件。',
          ],
        },
        {
          id: 'names',
          title: '文件名称',
          list: [
            '`index.md` 用于概览中的通用规则。',
            '`colors.md` 用于 ID 为 `colors` 的分区。',
            '`color.text.md` 用于同名分组或令牌。',
          ],
        },
        {
          id: 'write',
          title: '编写规则',
          text: [
            '说明何时使用此令牌，以及可以用什么替代。在 Markdown 中输入 `{color.fg.default}` 可链接到令牌卡片。代码块中的引用仍显示为纯文本。',
          ],
          code: '## 推荐\n\n- 将 {color.bg.default} 与 {color.fg.default} 搭配使用。\n\n## 避免\n\n- 直接使用调色板颜色。',
        },
        {
          id: 'pages',
          title: '在菜单中添加一页',
          steps: [
            '创建 `pages/usage.md`，首行写入 `# Using tokens`。这个标题会显示在菜单中。',
            '将令牌名称放在花括号中即可链接到卡片，例如 `{color.text.primary}`。',
            '打开设置 → 发布 → 页面，检查 `pages/*.md` 是否匹配文件。保存并测试页面链接。',
          ],
        },
      ],
    },
    audit: {
      title: '审计',
      lead: '检查对比度、数值梯度和代码中的令牌使用情况。',
      blocks: [
        {
          id: 'read',
          title: '解读报告',
          list: [
            '“违规”表示对比度低于阈值。请调整颜色并重新检查。',
            '“查看”表示需要核对令牌在界面中的实际用途。符合预期时可保留原值。',
            '“正常”表示未发现问题。',
          ],
        },
        {
          id: 'text',
          title: '文字对比度',
          text: [
            'WCAG AA 要求普通文字的对比度至少为 4.5:1，大号文字至少为 3:1。请在每个主题中检查这组颜色。',
            'Tokenbook 根据令牌名称自动配对。要指定文字和背景的颜色组合，请在配置中设置 `contrast`。',
          ],
        },
        {
          id: 'nonText',
          title: '边框和图标对比度',
          text: [
            '必要的边框、图标或焦点指示器与相邻颜色的对比度应至少为 3:1。请在出现问题的主题中检查。',
          ],
        },
        {
          id: 'apca',
          title: '比较 APCA 和 WCAG',
          text: [
            '对同一组文字色和背景色，比较 APCA 与 WCAG 的结果，检查适用的字号。如果结果不一致，请在实际界面中查看文字。',
          ],
        },
        {
          id: 'graph',
          title: '对调色板的引用',
          text: [
            '查看其他令牌引用了哪些调色板颜色。删除没有引用的颜色前，先检查代码是否直接使用了它。',
          ],
        },
        {
          id: 'cvd',
          title: '状态颜色',
          text: [
            '模拟不同的色觉情况，比较成功、错误和警告状态的颜色。若难以区分，请添加文字或图标。',
          ],
        },
        {
          id: 'scale',
          title: '色阶',
          text: ['检查亮度变化不符合顺序的色阶，也要比较不同色系中编号相同的色阶。'],
        },
        {
          id: 'grid',
          title: '间距和排版',
          text: ['审计会标出不符合 4 px 网格的间距和小于 12 px 的字号。请对照设计系统的规则检查。'],
        },
        {
          id: 'system',
          title: '状态和主题',
          text: [
            '检查缺失的状态，以及切换主题后不变的颜色或阴影。审计还会标出小于 2 px 的焦点轮廓和缺少减少动效版本的动画。',
          ],
        },
        {
          id: 'usage',
          title: '在代码中查找令牌',
          text: [
            '打开设置 → 审计 → 代码中的使用情况。输入相对于配置文件所在目录的路径并保存。如需单次扫描，运行 `npx tokenbook usage ./src`。',
            '报告会列出 CSS 变量引用，以及与令牌值匹配的十六进制颜色和像素尺寸。删除令牌前，请确认扫描包含了所有相关目录。',
            '如果报告建议用 `size.8` 替换 `8px`，请检查代码行和令牌卡片。确认每个主题中该令牌都适合这个属性。',
          ],
        },
        {
          id: 'cli',
          title: '从终端运行审计',
          text: [
            '运行 `npx tokenbook audit`。若对比度不达标，命令会返回退出码 1。添加 `--json` 可输出 JSON。',
          ],
        },
        {
          id: 'off',
          title: '关闭检查',
          text: [
            '在设置 → 审计 → 审计检查中关闭检查项并保存。`npx tokenbook audit` 也会跳过该项。',
          ],
        },
      ],
    },
    ai: {
      title: 'AI',
      lead: '在设置中选择模型，或向外部助手提供上下文文件和 MCP 访问权限。',
      blocks: [
        {
          id: 'assistant',
          title: '连接 AI 助手',
          steps: [
            '打开设置 → AI，点击连接 AI，选择提供商。',
            '如果还没有密钥，请点击“获取 API 密钥”。将模板复制到 `tokenbook.config.json` 同目录下的 `.env.local`，在等号后粘贴密钥。不要将此文件提交到 Git。下方以 OpenAI 为例。',
            '自定义服务器需要同时设置 `AI_BASE_URL` 和 `AI_API_KEY`。本地服务器只需设置 `AI_BASE_URL=http://127.0.0.1:11434/v1`。',
            '保存文件并返回设置窗口。“找到 API 密钥”表示编辑器已读取密钥。编辑器会自动获取模型列表，不会发送项目数据或生成回复。',
            '选择模型。如果模型支持调节推理深度，请拖动滑块。选择“自动”可根据任务调整深度。',
            '选择“不推理”可关闭推理。如果没有此选项，请尝试其他模型。“低”仍会启用推理。',
            '点击“保存”。Tokenbook 将选择保存在 `.tokenbook/ai.json` 中。点击配置可更改选择。',
            '列表不可用时，请检查权限并点击“重试”。已保存的模型仍会显示。能读取列表不代表模型一定会回复。',
            '用卡片上的开关关闭助手。关闭助手或切换提供商会清空对话和草稿。密钥保留在环境变量中。重新开启后会使用已保存的模型和推理深度。',
          ],
          code: 'OPENAI_API_KEY=your-openai-key',
        },
        {
          id: 'assistant-chat',
          title: '在对话中切换模型',
          text: [
            '点击编辑器右下角的询问 AI。输入问题或选择当前页面的示例。发送前可以编辑问题。',
            '在输入框底部选择同一提供商的模型，在旁边的列表中选择可用的推理深度。选择从下一条消息开始生效，仅用于当前对话。',
            '只有一个可用级别时，推理深度固定。“模型默认”表示由提供商决定。切换模型后若出现“确认”，请在发送前检查新设置。',
            '最多输入 4000 个字符。按 Enter 发送，Shift+Enter 换行。等待时可以起草下一条消息，停止或重试不会清除草稿。',
            '点击“新对话”会清空历史、草稿和附加主题，并恢复项目默认设置。上一段对话中的更改将无法撤销。',
          ],
        },
        {
          id: 'assistant-data',
          title: '模型会收到哪些数据',
          text: [
            '请求包含问题、语言和页面类型。询问 Tokenbook 的用法时，助手会附上本地帮助摘录。回复下方的链接可打开对应章节。询问具体令牌时，请求中可能包含该令牌的值。',
            '处理项目问题时，助手可能附上当前版本最近的至多八条消息、部分可见令牌和规则、审计结果及选中的更改。发送范围受发布和上下文设置限制。',
            '生成描述或规则时还会发送未保存的草稿。请确认可以共享这些内容。不要在对话中输入密钥。',
          ],
        },
        {
          id: 'assistant-use',
          title: '检查建议',
          steps: [
            '在令牌卡片上点击“询问 AI”，在审计中点击“建议修复”，或在更新日志中点击“解释更改”。检查问题后发送。点击主题旁的叉号可移除主题。',
            '如果模型建议更改值，请点击“检查更改”。比较值、受影响的令牌和预计的审计结果。此时文件尚未更改。',
            '点击“应用更改”只会更新一个定义。只要项目版本未变，便可在同一对话中撤销更改。如有冲突，请重新提问。',
            '将描述和规则插入表单，编辑后保存。等待回复时修改文本会取消请求。',
          ],
        },
        {
          id: 'files',
          title: 'AI 上下文文件',
          list: [
            '`llms.txt` 包含概览和链接。',
            '`llms-full.txt` 将详细上下文汇总到一个文件中。',
            '`tokens.md` 以 Markdown 格式列出令牌。`tokens.json` 提供结构化数据。',
            '`DESIGN.md` 概述设计系统。',
          ],
        },
        {
          id: 'update',
          title: '更新文件副本',
          text: [
            '保存令牌、设计规范、设置或导入结果时，编辑器会更新副本。默认保存在构建目录。可在“AI 上下文”或设置 → AI 中更改路径。',
            '在编辑器外修改源文件后，请先备份对副本所做的手动更改，再点击“更新副本”。Tokenbook 会覆盖选中的文件，并标明哪些文件有变化。',
            '如果提示副本更新失败，原有更改已经保存。请检查路径和写入权限后重试。',
            '要一次性导出到其他目录，请运行 `npx tokenbook context --out docs-context`。',
          ],
        },
        {
          id: 'mcp',
          title: '连接 MCP 客户端',
          steps: [
            '打开设置 → AI → MCP 服务器，启用服务器并选择工具。运行 `npx tokenbook mcp --port 3100` 进行本地测试。',
            '将终端显示的网址输入支持 HTTP MCP 的客户端。在编辑器的 AI 上下文 → MCP 服务器中复制示例问题。示例取决于已启用的工具。',
            '展开“智能体任务”中的场景。智能体需要访问本地项目才能运行命令并通过 Git 比较更改。',
            '发布时请在 Node.js 主机上依次运行 `npx tokenbook build` 和 `npx tokenbook start --port 8080`。保留配置和源文件。若包含私有数据，请限制访问。',
          ],
        },
      ],
    },
    settings: {
      title: '设置与发布',
      lead: '为团队设置文档并选择要发布的内容。',
      blocks: [
        {
          id: 'project',
          title: '网站名称、语言和主题',
          text: [
            '在“常规”中输入网站名称、描述和链接。在“语言”中选择默认语言并启用其他语言。在“外观”中设置主题。',
            '要添加自定义翻译，请下载模板，翻译文本后上传文件。保留变量名称和 `#`。英语复数形式示例为 `{count, plural, one {# token} other {# tokens}}`。',
          ],
        },
        {
          id: 'assistant',
          title: 'AI 助手',
          text: ['在“AI”选项卡中连接模型或更改设置。点击编辑器右下角的按钮打开对话。'],
          related: {
            topic: 'ai',
            block: 'assistant',
            label: '连接并使用助手',
          },
        },
        {
          id: 'generate',
          title: '保存样式文件',
          steps: [
            '打开 CSS 并选择格式。切换选项卡可预览各个文件。',
            '输入相对于 `tokenbook.config.json` 所在目录的路径，例如 SwiftUI 用 `src/styles/tokens.swift`，Android 用 `src/styles/tokens.xml`。留空时会跳过该文件，即使输入框显示了示例路径。',
            '在 CSS 页面点击“保存”才能写入文件。设置 → 发布仅保存格式和路径。',
          ],
        },
        {
          id: 'show',
          title: '选择访客可见的内容',
          text: [
            '在“发布”中选择令牌分区和页面。在“外观”中设置菜单和令牌卡片。保存设置后重新构建网站。',
          ],
        },
        {
          id: 'import',
          title: '导入 Figma 变量',
          text: [
            '在 `tokenbook.config.json` 同目录的 `.env.local` 中设置 `FIGMA_TOKEN`，确保令牌具有 `file_variables:read` 权限。重新启动 `npx tokenbook dev`。',
            '在“导入”中输入 Figma 文件网址或文件键。保存设置并点击“从 Figma 获取”。如果没有 API 访问权限，请上传变量 JSON 文件。',
          ],
        },
        {
          id: 'agents',
          title: '审计和 AI 上下文',
          text: [
            '在“审计”中选择检查项和扫描目录。在“AI”中选择上下文文件、要包含的数据和要启用的 MCP 工具。',
          ],
        },
        {
          id: 'save',
          title: '保存更改',
          text: [
            '点击“保存”。如果验证失败，请修正提示中指定的字段后重试。',
            '如果文件已更改，请展开“与文件比较”。点击“重置”会丢弃草稿并从磁盘重新加载设置。',
            '点击“保留我的修改并继续”将更改应用到最新版本。请检查列表，每个修改过的列表都会整体替换文件中的对应列表。点击“保存”后才会写入。',
            '如果无法比较版本，请复制草稿，重新打开表单并再次应用更改。',
          ],
        },
        {
          id: 'build',
          title: '构建和启动网站',
          text: [
            '运行 `npx tokenbook build`，将 `tokenbook-static/` 的内容上传到静态托管服务。要指定其他输出目录，请设置 `output` 或传入 `--out`。',
            '首次构建时使用空目录，或使用包含上下文副本和 `.tokenbook-context` 的目录。重新构建时会保留自行添加的文件，例如 `CNAME`。若路径冲突，请移动自己的文件后重试。',
            '运行 `npx tokenbook start --host 127.0.0.1 --no-mcp` 在本地预览。若构建时使用了 `--out` 或 `--base-path`，启动服务器时请传入相同选项。',
          ],
        },
        {
          id: 'github',
          title: 'GitHub Pages',
          steps: [
            '新项目请运行 `npx tokenbook init --github`。该命令会添加工作流，并将 `basePath` 设为目录名。已有配置的项目请手动添加工作流。',
            '如果目录名与仓库名不同，请调整 `basePath`。在 GitHub 中选择 Settings → Pages → Source → GitHub Actions。',
            '工作流在拉取请求中检查令牌，并在推送到 `main` 时发布网站。',
          ],
        },
        {
          id: 'hidden',
          title: '隐藏内容',
          text: [
            '在 `dev` 中，隐藏的分区和停用的内置页面仍然可见，构建时会排除这些内容。请在“页面”中单独选择 Markdown 页面。如需限制访问，请在托管服务中设置权限。',
          ],
        },
        {
          id: 'versions',
          title: '网站版本和更新日志',
          text: [
            '为每个版本单独指定构建目录，例如运行 `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`。按指定路径部署网站，在设置 → 常规 → 网站版本中添加网址。',
            '打开更新日志 → 工作区，点击“切换版本”。输入 Git 分支、标签或提交并点击“比较”。按主题筛选更改的值和新增的对比度问题。“历史记录”显示已保存的条目。',
            '在手机上展开“筛选”。选择“通过引用”查看继承了新值的令牌。如果列表为空，请点击“重置筛选条件”。',
            '在“比较组件”中选择示例、宽度和状态。配置 `playground` 可启用此面板。链接包含 Git 版本和预览设置。请在相同项目和文件下打开链接以重现比较结果。',
          ],
        },
        {
          id: 'snapshots',
          title: '截取组件预览',
          text: [
            '安装 Playwright 和 Chromium。复制示例链接，用它替换 `npx tokenbook snapshots "URL" --out shots-01` 中的 `URL`。请使用新目录。',
          ],
        },
        {
          id: 'history',
          title: '记录更改并检查构建',
          text: [
            '编辑器或导入操作更改网站令牌时，会在 `tokenbook-changes/` 中添加记录。手动修改后，请在提交前运行 `npx tokenbook diff --git HEAD --record`。添加 `--name 1.2.0` 可为记录命名。',
            '在 CI 中拉取合并请求的目标分支。如果是 `origin/main`，请运行 `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings`。若目标分支不同，请替换 `origin/main`。新增警告会导致检查失败。',
          ],
          related: {
            topic: 'tokens',
            block: 'check',
            label: '发布前检查构建',
          },
        },
      ],
    },
  },
};
export default zh;
