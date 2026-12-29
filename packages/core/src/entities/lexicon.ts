/**
 * Technology vocabulary used by the entity extractor.
 *
 * This list is a long-lived product asset, not a one-off constant: every name it
 * misses is a name a model can fabricate into a resume without being caught. It
 * matters most for Chinese text, where the proper-noun heuristics in extract.ts do
 * not apply (no capitalisation signal) and the lexicon is the only defence.
 *
 * Entries are written in their natural form and normalised at load time, so
 * "Node.js", "node.js" and "NodeJS" all collapse to the same key.
 */
const RAW_TECH_TERMS = [
  // Languages
  'JavaScript', 'TypeScript', 'Python', 'Java', 'Kotlin', 'Scala', 'Go', 'Golang',
  'Rust', 'C', 'C++', 'C#', 'Objective-C', 'Swift', 'Ruby', 'PHP', 'Perl', 'Lua',
  'R', 'MATLAB', 'Julia', 'Haskell', 'Erlang', 'Elixir', 'Clojure', 'Dart', 'Zig',
  'Shell', 'Bash', 'PowerShell', 'SQL', 'PL/SQL', 'GraphQL', 'Solidity', 'Assembly',

  // Frontend
  'React', 'React Native', 'Vue', 'Vue.js', 'Angular', 'Svelte', 'SolidJS', 'Preact',
  'Next.js', 'Nuxt', 'Remix', 'Astro', 'Gatsby', 'jQuery', 'Redux', 'MobX', 'Zustand',
  'Tailwind', 'Tailwind CSS', 'Sass', 'Less', 'styled-components', 'Webpack', 'Vite',
  'Rollup', 'esbuild', 'Babel', 'Turbopack', 'Parcel', 'Electron', 'Tauri', 'Flutter',
  'WebAssembly', 'WebRTC', 'WebSocket', 'Three.js', 'D3.js', 'ECharts', 'Ant Design',

  // Backend frameworks
  'Node.js', 'Express', 'Koa', 'NestJS', 'Fastify', 'Deno', 'Bun',
  'Django', 'Flask', 'FastAPI', 'Tornado', 'Celery', 'Sanic',
  'Spring', 'Spring Boot', 'Spring Cloud', 'MyBatis', 'Hibernate', 'Netty', 'Dubbo',
  'Rails', 'Laravel', 'Symfony', 'Gin', 'Echo', 'Fiber', 'Actix', 'Axum', 'ASP.NET',
  '.NET', 'gRPC', 'Thrift', 'Protobuf', 'OpenAPI', 'Swagger', 'tRPC',

  // Data stores
  'MySQL', 'PostgreSQL', 'Postgres', 'SQLite', 'MariaDB', 'Oracle', 'SQL Server',
  'MongoDB', 'Redis', 'Memcached', 'Cassandra', 'HBase', 'DynamoDB', 'Neo4j',
  'Elasticsearch', 'OpenSearch', 'Solr', 'ClickHouse', 'Doris', 'StarRocks', 'Druid',
  'InfluxDB', 'TimescaleDB', 'Prometheus', 'Snowflake', 'BigQuery', 'Redshift',
  'DuckDB', 'TiDB', 'CockroachDB', 'etcd', 'ZooKeeper', 'MinIO', 'Ceph',

  // Vector / search (relevant to the AI-application target roles)
  'Pinecone', 'Weaviate', 'Milvus', 'Qdrant', 'Chroma', 'FAISS', 'pgvector',
  'LanceDB', 'Vespa', 'Elastic',

  // Data engineering
  'Spark', 'Apache Spark', 'PySpark', 'Flink', 'Apache Flink', 'Hadoop', 'MapReduce',
  'Hive', 'Presto', 'Trino', 'Kafka', 'Apache Kafka', 'Pulsar', 'RabbitMQ', 'RocketMQ',
  'ActiveMQ', 'NATS', 'Airflow', 'Dagster', 'Prefect', 'dbt', 'Luigi', 'Beam',
  'Debezium', 'Iceberg', 'Delta Lake', 'Hudi', 'Parquet', 'Avro', 'ORC',

  // ML / AI
  'PyTorch', 'TensorFlow', 'Keras', 'JAX', 'scikit-learn', 'sklearn', 'XGBoost',
  'LightGBM', 'CatBoost', 'NumPy', 'pandas', 'Polars', 'SciPy', 'Matplotlib',
  'Hugging Face', 'Transformers', 'ONNX', 'TensorRT', 'vLLM', 'Triton', 'DeepSpeed',
  'LangChain', 'LlamaIndex', 'LangGraph', 'Haystack', 'Semantic Kernel', 'DSPy',
  'OpenAI', 'Anthropic', 'Claude', 'GPT', 'Gemini', 'Llama', 'Qwen', 'DeepSeek',
  'Mistral', 'Stable Diffusion', 'Whisper', 'CLIP', 'BERT', 'T5',
  'RAG', 'LoRA', 'QLoRA', 'RLHF', 'SFT', 'PEFT', 'MCP',
  '检索增强', '检索增强生成', '检索增强问答',
  'MLflow', 'Weights & Biases', 'Kubeflow', 'SageMaker', 'Ray', 'Optuna',
  'OpenCV', 'YOLO', 'NLTK', 'spaCy', 'Gensim',

  // Cloud / infra
  'AWS', 'Azure', 'GCP', 'Google Cloud', 'Alibaba Cloud', 'Tencent Cloud', 'Huawei Cloud',
  'EC2', 'S3', 'Lambda', 'ECS', 'EKS', 'RDS', 'SQS', 'SNS', 'CloudFront', 'Route 53',
  'Docker', 'Kubernetes', 'K8s', 'Helm', 'Istio', 'Envoy', 'Nginx', 'Apache', 'HAProxy',
  'Terraform', 'Pulumi', 'Ansible', 'Puppet', 'Chef', 'Vagrant', 'OpenStack',
  'Jenkins', 'GitLab CI', 'GitHub Actions', 'CircleCI', 'Travis CI', 'ArgoCD', 'Tekton',
  'Consul', 'Vault', 'Grafana', 'Loki', 'Jaeger', 'Zipkin', 'OpenTelemetry', 'Datadog',
  'Sentry', 'ELK', 'Logstash', 'Kibana', 'Fluentd', 'Zabbix', 'Nagios',
  'Serverless', 'Cloudflare', 'Vercel', 'Netlify', 'Supabase', 'Firebase', 'Heroku',
  'Railway', 'Fly.io', 'Render',

  // Practices / tooling
  'Git', 'SVN', 'Linux', 'Unix', 'Ubuntu', 'CentOS', 'Debian', 'Alpine', 'macOS',
  'Windows', 'Nix', 'Bazel', 'Maven', 'Gradle', 'npm', 'pnpm', 'Yarn', 'Poetry', 'uv',
  'Jest', 'Vitest', 'Playwright', 'Cypress', 'Selenium', 'pytest', 'JUnit', 'Mocha',
  'Testing Library', 'Storybook', 'ESLint', 'Prettier', 'Ruff', 'mypy', 'Sonar',
  'Jira', 'Confluence', 'Figma', 'Postman', 'Charles', 'Wireshark',

  // Architecture concepts specific enough to be fabrications when unfounded
  'Microservices', 'Monorepo', 'Event Sourcing', 'CQRS', 'DDD', 'Service Mesh',
  'API Gateway', 'Load Balancer', 'CDN', 'CI/CD', 'DevOps', 'SRE', 'MLOps', 'LLMOps',
  'OAuth', 'OAuth2', 'JWT', 'SAML', 'OIDC', 'SSO', 'RBAC', 'TLS', 'mTLS',
  'REST', 'RESTful', 'SOAP', 'MQTT', 'AMQP', 'SSE',

  // Chinese-language technical terms — the lexicon is the only defence here,
  // since the capitalisation heuristics cannot fire on Chinese text.
  '微服务', '分布式', '高并发', '高可用', '负载均衡', '服务治理', '服务发现',
  '消息队列', '读写分离', '分库分表', '数据仓库', '数据湖', '数据中台', '实时计算',
  '离线计算', '流批一体', '向量数据库', '向量检索', '召回', '精排', '粗排',
  '知识图谱', '推荐系统', '搜索引擎', '大模型', '多模态', '提示词', '智能体',
  '强化学习', '深度学习', '机器学习', '自然语言处理', '计算机视觉', '语音识别',
  '容器化', '灰度发布', '蓝绿部署', '熔断', '限流', '降级', '链路追踪',
] as const;

/**
 * Variant → canonical mappings applied during normalisation.
 *
 * Without these, a model writing "Kubernetes" where the resume said "K8s" would be
 * flagged as fabricating a technology the user never claimed — a false positive on
 * the most common alias in the industry. Keys are matched case-insensitively both
 * before and after character normalisation.
 */
const RAW_SYNONYMS: Record<string, string> = {
  // Technology aliases
  'k8s': 'kubernetes',
  'k-8-s': 'kubernetes',
  'postgres': 'postgresql',
  'pg': 'postgresql',
  'js': 'javascript',
  'ts': 'typescript',
  'py': 'python',
  'golang': 'go',
  'node': 'nodejs',
  'node.js': 'nodejs',
  'vue.js': 'vue',
  'nuxt.js': 'nuxt',
  'next': 'nextjs',
  'next.js': 'nextjs',
  '.net': 'dotnet',
  'asp.net': 'aspnet',
  'sklearn': 'scikitlearn',
  'scikit-learn': 'scikitlearn',
  'tf': 'tensorflow',
  'hf': 'huggingface',
  'hugging face': 'huggingface',
  'wandb': 'weightsandbiases',
  'weights & biases': 'weightsandbiases',
  'gcp': 'googlecloud',
  'google cloud platform': 'googlecloud',
  'aliyun': 'alibabacloud',
  '阿里云': 'alibabacloud',
  '腾讯云': 'tencentcloud',
  'es': 'elasticsearch',
  'mq': 'messagequeue',
  '消息中间件': 'messagequeue',
  'ci/cd': 'cicd',
  // Same claim, different wording. Kept tight on purpose: "向量检索" is not RAG.
  'rag': 'rag',
  '检索增强': 'rag',
  '检索增强生成': 'rag',
  '检索增强问答': 'rag',
  'llm': 'largelanguagemodel',
  '大语言模型': 'largelanguagemodel',
  '大模型': 'largelanguagemodel',
  'nlp': 'naturallanguageprocessing',
  '自然语言处理': 'naturallanguageprocessing',
  'cv': 'computervision',
  '计算机视觉': 'computervision',
  'ml': 'machinelearning',
  '机器学习': 'machinelearning',
  'dl': 'deeplearning',
  '深度学习': 'deeplearning',
  'rl': 'reinforcementlearning',
  '强化学习': 'reinforcementlearning',
  '向量库': 'vectordatabase',
  '向量数据库': 'vectordatabase',

  // Metric units. Needed so "30 毫秒" and "30ms" compare equal; without this the
  // validator would reject a legitimate unit translation as a fabricated number.
  'ms': 'ms',
  '毫秒': 'ms',
  'millisecond': 'ms',
  'milliseconds': 'ms',
  '秒': 's',
  'sec': 's',
  'second': 's',
  'seconds': 's',
  '分钟': 'min',
  'minute': 'min',
  'minutes': 'min',
  '小时': 'h',
  'hour': 'h',
  'hours': 'h',
  '天': 'd',
  'day': 'd',
  'days': 'd',
  '倍': 'x',
  'times': 'x',
  '个': '',
  '人': 'people',
  'person': 'people',
  '次': 'times',
  '万': '0000',
  'percent': '%',
  '百分点': '%',
};

function normaliseChars(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[\s\-_/\\.]/g, '');
}

const SYNONYMS = new Map<string, string>();
for (const [variant, canonical] of Object.entries(RAW_SYNONYMS)) {
  SYNONYMS.set(variant.toLowerCase().trim(), canonical);
  SYNONYMS.set(normaliseChars(variant), canonical);
}

/**
 * Collapses a surface form to a comparison key.
 *
 * Synonyms are consulted twice — once on the lowercased original and once after
 * character stripping — because entries like ".net" only survive lookup before
 * punctuation is removed.
 */
export function normalizeEntity(raw: string): string {
  const lowered = raw.toLowerCase().trim();
  const bySurface = SYNONYMS.get(lowered);
  if (bySurface !== undefined) return bySurface;

  const stripped = normaliseChars(lowered);
  const byStripped = SYNONYMS.get(stripped);
  if (byStripped !== undefined) return byStripped;

  return stripped;
}

export const TECH_LEXICON: ReadonlySet<string> = new Set(
  RAW_TECH_TERMS.map((term) => normalizeEntity(term)),
);

/** Longest term length in words, so the n-gram scan knows how wide to look. */
export const MAX_TECH_TERM_WORDS = RAW_TECH_TERMS.reduce(
  (max, term) => Math.max(max, term.split(/\s+/).length),
  1,
);

/** Surface forms of Chinese lexicon entries, matched by substring scan. */
export const CJK_TECH_TERMS: readonly string[] = RAW_TECH_TERMS.filter((term) =>
  /[\u4e00-\u9fff]/.test(term),
);

export const TECH_TERM_COUNT = RAW_TECH_TERMS.length;
