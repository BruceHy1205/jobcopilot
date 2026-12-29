import { useEffect, useState } from 'react';
import {
  type CareerProfile,
  type Experience,
  ModelProviderError,
  type Seniority,
  emptyProfile,
  parseResume,
} from '@jc/core';
import { createProvider } from '../../provider/create.js';
import { Badge, Button, Callout, Card, Input, SectionTitle, Spinner, Textarea } from '../../ui/primitives.js';
import { loadProfile, saveProfile } from '../../storage/profile.js';
import { isConfigured, hydrateSettings, providerSettings } from '../../storage/settings.js';

const SENIORITY_LABEL: Record<Seniority, string> = {
  junior: '初级（<2年）',
  mid: '中级（2-5年）',
  senior: '高级（5-10年）',
  'staff+': '资深/技术负责人',
};

function blankExperience(): Experience {
  return {
    id: `exp-${Date.now().toString(36)}`,
    company: '',
    role: '',
    period: { start: '', end: '' },
    originalText: '',
    bullets: [],
  };
}

export function ProfileEditor() {
  const [profile, setProfile] = useState<CareerProfile>(emptyProfile());
  const [rawText, setRawText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [altered, setAltered] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void loadProfile().then(setProfile);
  }, []);

  const update = (patch: Partial<CareerProfile>) => {
    setProfile((current) => ({ ...current, ...patch }));
    setSaved(false);
  };

  const updateExperience = (id: string, patch: Partial<Experience>) => {
    update({
      experiences: profile.experiences.map((exp) => (exp.id === id ? { ...exp, ...patch } : exp)),
    });
  };

  const save = async () => {
    const next = { ...profile, version: profile.version + 1 };
    await saveProfile(next);
    setProfile(next);
    setSaved(true);
  };

  const autoParse = async () => {
    setParsing(true);
    setParseError(null);
    setAltered([]);
    try {
      const settings = hydrateSettings(await providerSettings.getValue());
      if (!isConfigured(settings)) {
        setParseError('先在上面配好 API Key，解析要调用模型。也可以先开演示模式。');
        return;
      }
      const result = await parseResume(
        { provider: createProvider(settings, { profile: emptyProfile() }), locale: settings.locale },
        rawText,
      );
      // Merge rather than replace: target roles and confirmed facts are the user's own
      // input and must survive a re-parse.
      setProfile((current) => ({
        ...current,
        version: current.version + 1,
        seniority: result.profile.seniority,
        experiences: result.profile.experiences,
        skills: result.profile.skills,
        education: result.profile.education,
      }));
      setAltered(result.alteredExperiences);
      setSaved(false);
    } catch (error) {
      setParseError(error instanceof ModelProviderError ? error.message : '解析失败。');
    } finally {
      setParsing(false);
    }
  };

  return (
    <section className="space-y-4">
      <div>
        <SectionTitle hint="纯文本，不用排版">粘贴简历</SectionTitle>
        <Textarea
          rows={8}
          placeholder="把简历内容粘贴到这里，然后点自动整理。也可以跳过这步，直接在下面手填。"
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="mt-2 flex items-center gap-2">
          <Button
            variant="secondary"
            disabled={rawText.trim().length < 50 || parsing}
            onClick={() => void autoParse()}
          >
            {parsing ? (
              <>
                <Spinner /> 正在整理
              </>
            ) : (
              '自动整理成结构化'
            )}
          </Button>
          <span className="text-[11px] text-ink-400">
            {profile.experiences.length === 0
              ? '整理时会调用一次轻量模型；演示模式下用规则切段落'
              : '整理时会调用一次轻量模型'}
          </span>
        </div>
        {parseError ? (
          <Callout tone="bad">
            {parseError}
          </Callout>
        ) : null}
        {altered.length > 0 ? (
          <Callout tone="warn" title="有几段经历的原文被模型改动了">
            {altered.join('、')}。这些段落的文字和你粘贴的不完全一致。
            后面的防造假检查以「你的原话」为基准，所以请在下面把原文改回你自己写的版本。
          </Callout>
        ) : null}
      </div>

      <div className="flex gap-2">
        <label className="block flex-1">
          <span className="mb-1 block text-[12px] font-medium">目标职位</span>
          <Input
            placeholder="AI 应用开发工程师，用逗号分隔多个"
            value={profile.targetRoles.join('，')}
            onChange={(e) =>
              update({
                targetRoles: e.target.value
                  .split(/[,，]/)
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
        <label className="block w-48">
          <span className="mb-1 block text-[12px] font-medium">级别</span>
          <select
            className="h-[30px] w-full rounded-md border border-ink-200 bg-white px-2 text-[13px] dark:border-ink-700 dark:bg-ink-900"
            value={profile.seniority}
            onChange={(e) => update({ seniority: e.target.value as Seniority })}
          >
            {Object.entries(SENIORITY_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <SectionTitle hint={`${profile.experiences.length} 段`}>工作与项目经历</SectionTitle>
        <div className="space-y-2">
          {profile.experiences.map((exp) => (
            <Card key={exp.id} className="space-y-2">
              <div className="flex gap-2">
                <Input
                  placeholder="公司"
                  value={exp.company}
                  onChange={(e) => updateExperience(exp.id, { company: e.target.value })}
                />
                <Input
                  placeholder="职位"
                  value={exp.role}
                  onChange={(e) => updateExperience(exp.id, { role: e.target.value })}
                />
                <Input
                  className="w-28"
                  placeholder="2021-03"
                  value={exp.period.start}
                  onChange={(e) =>
                    updateExperience(exp.id, { period: { ...exp.period, start: e.target.value } })
                  }
                />
                <Input
                  className="w-28"
                  placeholder="present"
                  value={exp.period.end}
                  onChange={(e) =>
                    updateExperience(exp.id, { period: { ...exp.period, end: e.target.value } })
                  }
                />
              </div>
              <Textarea
                rows={4}
                placeholder="这段经历的描述，按你简历里的原话写"
                value={exp.originalText}
                onChange={(e) => updateExperience(exp.id, { originalText: e.target.value })}
              />
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    update({ experiences: profile.experiences.filter((e) => e.id !== exp.id) })
                  }
                >
                  删除这段
                </Button>
              </div>
            </Card>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="mt-2"
          onClick={() => update({ experiences: [...profile.experiences, blankExperience()] })}
        >
          添加一段经历
        </Button>
      </div>

      <div>
        <SectionTitle hint="没填的项不会淘汰岗位">筛选条件</SectionTitle>
        <Card className="space-y-2">
          <p className="text-[12px] leading-relaxed text-ink-500 dark:text-ink-400">
            只在 JD 写清楚、并且和这里冲突时才会把岗位分到「条件冲突」。写得含糊的一律留下。改完要点下面的保存。
          </p>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium">可接受的城市</span>
            <Input
              placeholder="北京，上海，用逗号分隔。远程岗位不受城市限制"
              value={(profile.constraints.locations ?? []).join('，')}
              onChange={(e) =>
                update({
                  constraints: {
                    ...profile.constraints,
                    locations: e.target.value
                      .split(/[,，]/)
                      .map((item) => item.trim())
                      .filter(Boolean),
                  },
                })
              }
            />
          </label>
          <div className="flex gap-2">
            <label className="block flex-1">
              <span className="mb-1 block text-[12px] font-medium">最低年薪</span>
              <Input
                type="number"
                min={0}
                placeholder="例如 300000"
                value={profile.constraints.minSalary ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const amount = raw === '' ? undefined : Number(raw);
                  update({
                    constraints: {
                      ...profile.constraints,
                      minSalary: amount && amount > 0 ? amount : undefined,
                      salaryCurrency:
                        amount && amount > 0 ? (profile.constraints.salaryCurrency ?? 'CNY') : profile.constraints.salaryCurrency,
                    },
                  });
                }}
              />
            </label>
            <label className="block w-28">
              <span className="mb-1 block text-[12px] font-medium">币种</span>
              <select
                className="h-[30px] w-full rounded-md border border-ink-200 bg-white px-2 text-[13px] dark:border-ink-700 dark:bg-ink-900"
                value={profile.constraints.salaryCurrency ?? 'CNY'}
                onChange={(e) =>
                  update({
                    constraints: {
                      ...profile.constraints,
                      salaryCurrency: e.target.value as CareerProfile['constraints']['salaryCurrency'],
                    },
                  })
                }
              >
                {(['CNY', 'USD', 'EUR', 'GBP'] as const).map((currency) => (
                  <option key={currency} value={currency}>
                    {currency}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={profile.constraints.remoteOnly === true}
              onChange={(e) =>
                update({
                  constraints: { ...profile.constraints, remoteOnly: e.target.checked ? true : undefined },
                })
              }
            />
            只要远程
          </label>
          <label className="flex items-center gap-2 text-[12px]">
            <input
              type="checkbox"
              checked={profile.constraints.visaSponsorship === true}
              onChange={(e) =>
                update({
                  constraints: { ...profile.constraints, visaSponsorship: e.target.checked ? true : undefined },
                })
              }
            />
            我需要签证担保
          </label>
        </Card>
      </div>

      <label className="block">
        <SectionTitle>技能</SectionTitle>
        <Textarea
          rows={2}
          placeholder="Python，Spark，Kafka，用逗号分隔"
          value={profile.skills.map((s) => s.name).join('，')}
          onChange={(e) =>
            update({
              skills: e.target.value
                .split(/[,，]/)
                .map((s) => s.trim())
                .filter(Boolean)
                .map((name) => ({ name, sourceRefs: ['resume:skills-section'] })),
            })
          }
        />
      </label>

      {profile.confirmedFacts.length > 0 ? (
        <div>
          <SectionTitle hint="分析时视同简历原文">你补充确认过的事实</SectionTitle>
          <Card className="space-y-2">
            {profile.confirmedFacts.map((fact) => (
              <div key={fact.id} className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-ink-400">{fact.question}</p>
                  <p className="text-[12px]">{fact.answer}</p>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    update({
                      confirmedFacts: profile.confirmedFacts.filter((f) => f.id !== fact.id),
                    })
                  }
                >
                  删除
                </Button>
              </div>
            ))}
          </Card>
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-t border-ink-200 pt-3 dark:border-ink-800">
        <Button variant="primary" onClick={() => void save()}>
          保存简历
        </Button>
        {saved ? <Badge tone="good">已保存</Badge> : null}
      </div>
    </section>
  );
}
