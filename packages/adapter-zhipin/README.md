# @jc/adapter-zhipin

Boss直聘页面选择器。**不是主扩展的依赖。**

开源主仓库不得默认分发国内招聘平台的 DOM 读取配置（`OPEN-SOURCE-STRATEGY.md` §6）。这个包是拆仓前的过渡形态：代码已经独立，`@jc/ext` 不 import 它。

## 用法

1. 打开扩展设置 → 适配器
2. 把下面的 JSON 粘进去并保存
3. 打开一条职位详情，点「从当前页提取」

或在本机 fork 里把本包加入扩展依赖——那是你自己的分发，不是本项目的默认产物。

## 规则

- 只读当前页 DOM
- 不调站内 API、不翻页、不自动投递
- 使用者自行承担账号风险

```json
{
  "id": "zhipin",
  "version": 1,
  "urlPatterns": [
    "*://*.zhipin.com/job_detail/*",
    "*://www.zhipin.com/job_detail/*",
    "*://*.zhipin.com/web/geek/job*"
  ],
  "selectors": {
    "title": [".job-title .name", "h1.name", ".info-primary .name", ".job-name"],
    "company": [".company-info .name", ".sider-company .name", "a.company-name", ".company-name"],
    "description": [".job-sec-text", ".job-detail-section .job-sec-text", ".job-sec .text"],
    "salary": [".job-title .salary", "span.salary", ".salary"],
    "location": [".job-location", ".text-city"]
  }
}
```
