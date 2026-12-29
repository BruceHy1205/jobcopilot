import { useState } from 'react';
import { Badge, Button, Callout, Card, Input, SectionTitle } from '../../ui/primitives.js';
import { loadProfile } from '../../storage/profile.js';
import { providerSettings } from '../../storage/settings.js';
import { loadActiveAnalysis } from '../../storage/session.js';
import { loadActiveMock } from '../../storage/mock.js';
import { loadScreeningInbox } from '../../storage/screening.js';
import { buildExportPayload } from '../../storage/export.js';
import { toJsonResume, type JsonResumeContact } from '@jc/core';

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function DataControls() {
  const [exported, setExported] = useState(false);
  const [resumeExported, setResumeExported] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [contact, setContact] = useState<JsonResumeContact>({
    name: '',
    email: '',
    phone: '',
    city: '',
  });

  const exportAll = async () => {
    const [profile, settings, analysis, mock, screening] = await Promise.all([
      loadProfile(),
      providerSettings.getValue(),
      loadActiveAnalysis(),
      loadActiveMock(),
      loadScreeningInbox(),
    ]);
    downloadJson(
      `roleready-export-${stamp()}.json`,
      buildExportPayload({ profile, settings, analysis, mock, screening }),
    );
    setExported(true);
  };

  /**
   * JSON Resume document for external themes (jsonresume.org). Applies
   * accepted rewrite suggestions so the export matches what the user adopted
   * in the rewrite panel — still only facts already in the profile.
   */
  const exportJsonResume = async () => {
    const [profile, analysis] = await Promise.all([loadProfile(), loadActiveAnalysis()]);
    const accepted = analysis?.rewrite?.suggestions ?? [];
    const doc = toJsonResume(profile, {
      contact: {
        ...(contact.name ? { name: contact.name } : {}),
        ...(contact.email ? { email: contact.email } : {}),
        ...(contact.phone ? { phone: contact.phone } : {}),
        ...(contact.city ? { city: contact.city } : {}),
      },
      acceptedRewrites: accepted,
    });
    downloadJson(`resume-${stamp()}.json`, doc);
    setResumeExported(true);
  };

  const wipe = async () => {
    await chrome.storage.local.clear();
    setCleared(true);
    setConfirming(false);
    location.reload();
  };

  return (
    <section className="space-y-4">
      <div>
        <SectionTitle>导出</SectionTitle>
        <Card className="space-y-2">
          <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
            导出简历、批量收件箱、当前岗位分析和模拟面试记录。API Key 不会进入文件。
          </p>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => void exportAll()}>
              导出 JSON
            </Button>
            {exported ? <Badge tone="good">已下载</Badge> : null}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle hint="对接 jsonresume.org 主题">导出 JSON Resume</SectionTitle>
        <Card className="space-y-3">
          <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
            生成标准 <code>resume.json</code>，可直接丢进 JSON Resume 主题渲染排版。
            会套用你在改写面板里<strong>已接受</strong>的建议；联系方式不会写入 CareerProfile，仅在本页填写进这一次导出。
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Input
              placeholder="姓名"
              value={contact.name ?? ''}
              onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
            />
            <Input
              placeholder="邮箱"
              value={contact.email ?? ''}
              onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
            />
            <Input
              placeholder="手机"
              value={contact.phone ?? ''}
              onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
            />
            <Input
              placeholder="城市（可选）"
              value={contact.city ?? ''}
              onChange={(e) => setContact((c) => ({ ...c, city: e.target.value }))}
            />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="primary" onClick={() => void exportJsonResume()}>
              导出 resume.json
            </Button>
            {resumeExported ? <Badge tone="good">已下载</Badge> : null}
          </div>
        </Card>
      </div>

      <div>
        <SectionTitle>彻底清除</SectionTitle>
        <Card className="space-y-2">
          <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
            删除这台浏览器里本扩展写入的全部本地数据：简历、API Key、批量收件箱、分析记录、模拟面试。
            不可恢复。不会撤销你已经授予的网站访问权限，那要在 Chrome 的扩展详情里改。
          </p>
          {!confirming ? (
            <Button variant="danger" onClick={() => setConfirming(true)}>
              清除本机全部数据
            </Button>
          ) : (
            <div className="space-y-2">
              <Callout tone="bad" title="确认清除？">
                简历和 Key 都会立刻消失。如果你还想留着，先点上面的导出。
              </Callout>
              <div className="flex gap-2">
                <Button variant="danger" onClick={() => void wipe()}>
                  确认清除
                </Button>
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  取消
                </Button>
              </div>
            </div>
          )}
          {cleared ? <Badge tone="good">已清除</Badge> : null}
        </Card>
      </div>
    </section>
  );
}
