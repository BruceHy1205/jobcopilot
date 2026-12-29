import type { JdFacts } from '../../types/screening.js';

const REMOTE_RE = /远程办公|可远程|全远程|居家办公|远程|work from home|\bremote\b|\bwfh\b/i;
const HYBRID_RE = /混合办公|\bhybrid\b/i;
const ONSITE_RE = /坐班|驻场|到岗办公|on-?site|in[- ]office|office[- ]based/i;
const NEGATED_REMOTE_RE = /不支持远程|无法远程|不可远程|不能远程|非远程|no remote|not remote|not a remote/gi;
const NEGATED_ONSITE_RE = /不(?:要求|需要|用)?坐班|无需坐班|not on-?site|no on-?site/gi;

const CITY_ALIASES: readonly { normalized: string; aliases: readonly string[] }[] = [
  { normalized: 'beijing', aliases: ['北京', 'beijing'] },
  { normalized: 'shanghai', aliases: ['上海', 'shanghai'] },
  { normalized: 'shenzhen', aliases: ['深圳', 'shenzhen'] },
  { normalized: 'hangzhou', aliases: ['杭州', 'hangzhou'] },
  { normalized: 'guangzhou', aliases: ['广州', 'guangzhou'] },
  { normalized: 'chengdu', aliases: ['成都', 'chengdu'] },
  { normalized: 'nanjing', aliases: ['南京', 'nanjing'] },
  { normalized: 'wuhan', aliases: ['武汉', 'wuhan'] },
  { normalized: 'xian', aliases: ['西安', "xi'an", 'xian'] },
  { normalized: 'suzhou', aliases: ['苏州', 'suzhou'] },
  { normalized: 'chongqing', aliases: ['重庆', 'chongqing'] },
  { normalized: 'tianjin', aliases: ['天津', 'tianjin'] },
  { normalized: 'qingdao', aliases: ['青岛', 'qingdao'] },
  { normalized: 'dalian', aliases: ['大连', 'dalian'] },
  { normalized: 'xiamen', aliases: ['厦门', 'xiamen'] },
  { normalized: 'changsha', aliases: ['长沙', 'changsha'] },
  { normalized: 'zhengzhou', aliases: ['郑州', 'zhengzhou'] },
  { normalized: 'hefei', aliases: ['合肥', 'hefei'] },
  { normalized: 'ningbo', aliases: ['宁波', 'ningbo'] },
  { normalized: 'hongkong', aliases: ['香港', 'hong kong', 'hongkong'] },
  { normalized: 'taipei', aliases: ['台北', 'taipei'] },
  { normalized: 'singapore', aliases: ['新加坡', 'singapore'] },
  { normalized: 'sf', aliases: ['旧金山', 'san francisco', 'sf bay', 'bay area'] },
  { normalized: 'nyc', aliases: ['纽约', 'new york', 'nyc'] },
  { normalized: 'london', aliases: ['伦敦', 'london'] },
  { normalized: 'seattle', aliases: ['西雅图', 'seattle'] },
  { normalized: 'austin', aliases: ['奥斯汀', 'austin'] },
  { normalized: 'boston', aliases: ['波士顿', 'boston'] },
];

const UNSPECIFIED_LOCATION_RE = /全国|多地|多个城市|nationwide|multiple locations|various locations|several locations/i;
const LOCATION_LINE_RE = /(工作地点|工作城市|base location|location|based in)\s*[:：]/i;

export function canonicalCity(text: string): string | undefined {
  const folded = text.normalize('NFKC').toLowerCase();
  for (const city of CITY_ALIASES) {
    if (city.aliases.some((alias) => folded.includes(alias))) return city.normalized;
  }
  return undefined;
}

export function citiesIn(text: string): { raw: string; normalized: string }[] {
  const found: { raw: string; normalized: string }[] = [];
  const seen = new Set<string>();
  const folded = text.normalize('NFKC');
  for (const city of CITY_ALIASES) {
    for (const alias of city.aliases) {
      const index = folded.toLowerCase().indexOf(alias);
      if (index === -1) continue;
      if (seen.has(city.normalized)) break;
      seen.add(city.normalized);
      found.push({ raw: folded.slice(index, index + alias.length), normalized: city.normalized });
      break;
    }
  }
  return found;
}

function evidenceLine(text: string, pattern: RegExp): string | undefined {
  for (const line of text.split('\n')) {
    if (pattern.test(line)) return line.trim();
  }
  const match = pattern.exec(text);
  return match?.[0];
}

/**
 * Remote / hybrid / onsite. Contradictory positive signals become `unknown`
 * rather than a guess that could drop a job the user wanted.
 */
export function parseWorkMode(text: string): JdFacts['workMode'] {
  const cleaned = text.replace(NEGATED_REMOTE_RE, ' ').replace(NEGATED_ONSITE_RE, ' ');
  const remote = REMOTE_RE.test(cleaned);
  const hybrid = HYBRID_RE.test(cleaned);
  const onsite = ONSITE_RE.test(cleaned);
  const count = Number(remote) + Number(hybrid) + Number(onsite);
  if (count === 0) return { value: 'unknown' };
  if (remote && onsite && !hybrid) return { value: 'unknown' };
  if (hybrid) return { value: 'hybrid', evidence: evidenceLine(text, HYBRID_RE) };
  if (remote) return { value: 'remote', evidence: evidenceLine(text, REMOTE_RE) };
  return { value: 'onsite', evidence: evidenceLine(text, ONSITE_RE) };
}

/**
 * Cities are read from the location field, else from an explicit location line.
 *
 * Scanning the whole posting marks "我们服务北京客户" as the job's city. "全国"
 * and "multiple locations" stay empty so the constraint check treats them as unknown.
 */
export function parseLocations(input: { location?: string; description: string }): JdFacts['locations'] {
  const field = input.location?.trim();
  if (field) {
    if (UNSPECIFIED_LOCATION_RE.test(field)) return [];
    const cities = citiesIn(field);
    if (cities.length > 0) return cities;
  }
  const line = input.description.split('\n').find((item) => LOCATION_LINE_RE.test(item));
  if (!line || UNSPECIFIED_LOCATION_RE.test(line)) return [];
  return citiesIn(line);
}
