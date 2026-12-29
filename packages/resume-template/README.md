# @jc/resume-template

A4 程序员简历 HTML 渲染器。把 **JSON Resume**（含 JobCopilot `toJsonResume` 导出）或扩展格式（`work[].projects[]` + `skillGroups`）渲染成单列极简简历页，打印样式与预览对齐。

## 用法

```bash
# 从 JobCopilot 导出的 resume.json 出稿
node render.mjs path/to/resume.json dist/resume.html

# 示例数据
node render.mjs data/example-resume.json dist/resume.html

# 兼容回归（含 HTML 转义 / 两种数据形态）
node test-compat.mjs

# A4 页宽 / 页数检查（需本机 Chrome/Edge）
node check-a4.mjs
```

浏览器打开 HTML 后 **Ctrl+P**（A4、缩放 100%、边距无）即 PDF。

## 支持的输入

| 字段 | 说明 |
|---|---|
| `basics` | name / label / summary / email / phone / location |
| `work[].projects[]` | 扩展：项目名、tags、highlights |
| `work[].highlights` | 标准 JSON Resume / JobCopilot 导出 |
| `skillGroups[]` | 扩展：分组技能徽章 |
| `skills[]` | 标准：扁平技能徽章 |
| `education[]` | institution / studyType / area / 日期 |

## 与 JobCopilot 的衔接

1. 改写面板接受建议 → 设置页 **导出 resume.json**
2. `node render.mjs <导出>.json dist/resume.html`
3. 打印出 PDF

改写文本中的 `<` `>` `&` `"` 会转义，不会撑破版式。

## 样式来源

`template.reference.html` 为原版式参考稿（已去掉语言证书、假社交链接、示例个人项目）。相对参考稿保留 Font Awesome 图标与简介引号。
