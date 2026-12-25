/**
 * Local Zero-Server Hybrid Search Engine for STEM University Knowledge Base
 * Combines 3 retrieval channels via Reciprocal Rank Fusion (RRF):
 *   1. Sparse Lexical Channel: Field-weighted Bilingual BM25+ (Chinese n-grams + English/STEM terms)
 *   2. Dense Semantic Channel: 128-dim L2-normalized Float32 vector
 *      (28 curated STEM concept dims + 100 IDF-weighted sublinear subword hash dims,
 *       independently subspace-normalized so long chunks never dilute semantic concepts)
 *   3. Math Formula Channel: Normalized LaTeX & argument-invariant compact formula matching
 */

const CONCEPT_CLUSTERS = [
  { label: '弦振动与波动', terms: ['弦振动', '波动', '绳子', '抖动', '吉他弦', '横振动', '张力', '波速', '驻波', '节点', '腹点', '行波', '薄膜', '阻尼', 'wave', 'string', 'utt', 'uxx'] },
  { label: '热传导与扩散', terms: ['热传导', '导热', '传热', '散热', '豆腐块', '热量', '记账', '扩散', '细杆', '薄板', '热源', '温度', '比热', '傅里叶定律', 'heat', 'diffusion', 'ut'] },
  { label: '位势与调和函数', terms: ['拉普拉斯', '泊松', '位势', '稳恒', '稳态', '电势', '静电', '调和函数', '平均值', '无源', 'laplace', 'poisson', 'harmonic', 'delta'] },
  { label: '三类边界条件', terms: ['边界条件', '狄利克雷', '诺伊曼', '罗宾', '固定端', '自由端', '绝热', '自然冷却', '牛顿冷却', '弹簧', '弹性支撑', '左减右加', '左负右正', '外法向', '热流', '混合问题', '柯西', 'dirichlet', 'neumann', 'robin'] },
  { label: '边界与方程齐次化', terms: ['齐次化', '替身函数', '辅助函数', '边界不是零', '边界不是0', '非齐次边界', '方程齐次化', '抛物线', '一次函数', '二次函数', 'u=v+w', 'v=u-w', 'w(x,t)'] },
  { label: '叠加原理与格林函数', terms: ['叠加原理', '分而治之', '拆分', '线性算子', '德尔塔', '点热源', '基本解', '格林函数', '热核', 'superposition', 'green'] },
  { label: '杜哈梅齐次化原理', terms: ['齐次化原理', '杜哈梅', '秋千', '瞬时推力', '余波', '卷积', 'duhamel'] },
  { label: '方程分类与标准形', terms: ['分类', '化简', '标准形', '判别式', '双曲型', '抛物型', '椭圆型', '特征线', '特征方程', '雅可比', '特里科米', 'tricomi', 'hyperbolic', 'parabolic', 'elliptic'] },
  { label: '适定性与能量守恒', terms: ['适定性', '存在性', '唯一性', '稳定性', '病态', '相容性', '古典解', '线性', '非线性', '阶数', '能量积分', '能量守恒', '动能', '势能'] },
  { label: '特征值与正交基', terms: ['特征值', '特征函数', '特征向量', '对角化', '斯特姆', '斯图姆', '正交', '完备', '平方模', '自伴', '算子', 'sturm', 'liouville', 'eigen'] },
  { label: '分离变量流水线', terms: ['分离变量', '特征函数法', '待定系数', '拆积木', '五步流水线', '流水线', '偷懒', '免积分', '直接读系数', '降幂'] },
  { label: '零特征值陷阱', terms: ['零特征值', '漏掉', 'n=0', 'lambda0', '常数项', '两端自由', '两端绝热', '周期边界', '均温', '平均温度'] },
  { label: '共振与固有频率', terms: ['共振', '固有频率', '振幅爆炸', '无界', '弹簧断', '频率相同', '周期外力', '受迫振动', 'resonance'] },
  { label: '极坐标与欧拉方程', terms: ['极坐标', '柱坐标', '欧拉方程', '圆盘', '扇形', '圆环', '圆环不能丢', '挖空', '对数', '自然边界', '有界', '泊松公式', '泊松积分', 'euler', 'polar', 'ln'] },
  { label: '贝塞尔函数基础', terms: ['贝塞尔', '圆鼓面', '圆形', '圆柱', '衰减波', '诺伊曼函数', '半奇数阶', '幂级数', '正则奇点', '变系数', 'bessel', 'j0', 'j1', 'jn', 'nn'] },
  { label: '伽马函数与高斯积分', terms: ['伽马', '阶乘小数', '小数阶乘', '高斯积分', '延拓', 'gamma'] },
  { label: '贝塞尔递推与积分', terms: ['递推公式', '四大递推', '母公式', '升阶', '降阶', '贝塞尔积分', '积分口诀', '零点化简', '正零点', '零点', 'mu', "j0'", "j_0'", 'j1'] },
  { label: '傅里叶正交展开', terms: ['傅里叶', '正弦级数', '余弦级数', '广义傅里叶', '傅里叶-贝塞尔', '加权正交', '权函数', '投影', '展开系数', 'fourier'] },
  { label: '分部积分与边界项', terms: ['分部积分', '边界项', '高斯公式', '微元法', '中值定理', '证明'] },
  { label: '矩形与圆柱多变量', terms: ['矩形域', '圆柱体', '双曲正弦', '双曲余弦', '多自变量', '双重级数', '轴对称', 'sh', 'ch', 'sinh', 'cosh'] },
  { label: 'MATLAB 数值求解', terms: ['matlab', 'pdetool', 'pdepe', '有限元', '数值求解', '代码', '仿真', '画图', '网格'] },
  { label: '期末真题与应试速查', terms: ['期末', '真题', '测验题', '填空', '大题', '压轴', '速查', '决策树', '勘误', '易错', '防踩坑', '冲刺', '考试', '套路'] },
  { label: '知识库管理与模板', terms: ['知识库', '模板', '归档', '对话', '资料索引', '原书', 'pdf', 'word', 'obsidian', '轻重分离'] },
  { label: '常微分方程与求解', terms: ['常微分方程', '通解', '特解', '特征根', '常数变易', '初值问题', '二阶线性', 'ode'] },
  { label: '线性代数与向量空间', terms: ['线性代数', '矩阵', '行列式', '线性无关', '内积', '希尔伯特空间', '施密特', '基底', '向量空间'] },
  { label: '微积分与级数收敛', terms: ['微积分', '泰勒展开', '一致收敛', '逐项求导', '逐项积分', '洛必达', '级数收敛', 'calculus'] },
  { label: '电磁场与波动光学', terms: ['电磁场', '麦克斯韦', '静电场', '磁场', '电磁波', '波动光学', '干涉', '衍射', '波导', 'maxwell'] },
  { label: '量子力学与波函数', terms: ['量子力学', '薛定谔', '波函数', '本征态', '本征值', '哈密顿', '势阱', '氢原子', '球谐函数', 'quantum'] },
  { label: '基尔霍夫与电路定律', terms: ['基尔霍夫', '参考方向', '关联参考方向', '非关联', '吸收功率', '发出功率', '欧姆定律', '受控源', '独立源', '电压源', '电流源', '支路', '节点', '回路', 'kcl', 'kvl', 'vcr', 'vcvs', 'vccs', 'ccvs', 'cccs'] },
  { label: '电阻等效与一般分析', terms: ['等效变换', '星三角', '电桥平衡', '惠斯通', '分压', '分流', '电源等效', '输入电阻', '外加电源法', '加压求流', '节点电压法', '超节点', '网孔电流法', '回路电流法', '树支', '连支', '无伴电压源', '无伴电流源'] },
  { label: '戴维南与电路定理', terms: ['叠加定理', '齐性定理', '替代定理', '戴维南', '诺顿', '开路电压', '短路电流', '等效电阻', '最大功率传输', '特勒根', '互易定理', 'thevenin', 'norton', 'uoc', 'isc', 'req'] },
  { label: '运算放大器电路', terms: ['运算放大器', '运放', '虚短', '虚断', '倒向比例', '反相比例', '非倒向比例', '同相比例', '电压跟随器', '加法器', '减法器', 'op-amp', 'opamp'] },
  { label: '储能元件与动态三要素', terms: ['电容', '电感', '储能', '换路定则', '换路', '不能突变', '三要素法', '时间常数', '零输入响应', '零状态响应', '全响应', '暂态', '过渡过程', '一阶电路', 'tau', 'rc', 'rl'] },
  { label: '二阶阻尼与阶跃冲激', terms: ['二阶电路', '过阻尼', '临界阻尼', '欠阻尼', '无阻尼', '阶跃函数', '阶跃响应', '冲激函数', '冲激响应', '跃变', 'rlc'] },
  { label: '正弦相量与阻抗功率', terms: ['相量', '相量法', '相量图', '有效值', '初相', '相位差', '超前', '滞后', 'civil', '阻抗', '导纳', '感抗', '容抗', '有功功率', '无功功率', '视在功率', '复功率', '功率因数', '并联电容', 'phasor', 'rms'] },
  { label: '耦合电感与变压器', terms: ['耦合电感', '互感', '同名端', '去耦等效', '顺接', '反接', '空心变压器', '反映阻抗', '理想变压器', '变比', '全耦合', 'transformer'] },
  { label: '频率响应与谐振', terms: ['频率响应', '网络函数', '串联谐振', '并联谐振', '谐振频率', '品质因数', '通频带', '选择性', '波特图', '滤波器', '低通', '高通', '带通', 'bode'] },
  { label: '三相电路分析', terms: ['三相电路', '对称三相', '星形', '三角形', '线电压', '相电压', '线电流', '相电流', '中线', '一相计算', '二瓦计法', '两表法', '根号3'] },
];

const CONCEPT_DIMS = CONCEPT_CLUSTERS.length; // 38
const HASH_DIMS = 90;
const VEC_DIM = CONCEPT_DIMS + HASH_DIMS; // 128

const CJK_STOP = new Set([
  '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都', '一', '个', '上', '也', '很',
  '到', '说', '要', '去', '你', '会', '着', '没', '看', '好', '这', '那', '么', '吗', '呢', '吧',
  '啊', '把', '被', '让', '给', '中', '对', '与', '及', '或', '而', '为', '之', '其',
]);

function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function countOccurrences(haystack, needle, cap = 5) {
  let count = 0;
  let pos = 0;
  while (count < cap) {
    const idx = haystack.indexOf(needle, pos);
    if (idx < 0) break;
    count++;
    pos = idx + needle.length;
  }
  return count;
}

export function normalizeFormula(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\\(?:mathrm|text|operatorname|mathbf|boldsymbol|displaystyle|left|right|bigl|bigr|Bigl|Bigr|Big|big)\b/g, '')
    .replace(/\\dfrac/g, 'frac')
    .replace(/\\frac/g, 'frac')
    .replace(/\\prime/g, "'")
    .replace(/[\\_{}\s,;]/g, '');
}

function compactFormulaStr(norm) {
  // Strip common single/two-variable function arguments like (x), (r), (t), (x,t)
  // so J_0'(x) = -J_1(x) matches user query J_0'=-J_1 directly
  return norm.replace(/\([a-z0-9,]+\)/g, '');
}

export function tokenize(text) {
  const s = String(text || '').toLowerCase();
  const tokens = [];

  // 1. ASCII / math / alphanumeric tokens (preserve primes like j_0' -> j0', u_tt -> utt)
  const asciiMatches = s.match(/[a-z0-9_']+(?:-[a-z0-9]+)?/g);
  if (asciiMatches) {
    for (const t of asciiMatches) {
      if (t.length >= 2 || /^[a-z]$/.test(t)) tokens.push(t);
      if (t.includes('_')) {
        const stripped = t.replace(/_/g, '');
        if (stripped.length >= 2) tokens.push(stripped);
      }
    }
  }

  // 2. Chinese runs -> unigrams + bigrams + trigrams
  const cjkRuns = s.match(/[\u4e00-\u9fff]+/g);
  if (cjkRuns) {
    for (const run of cjkRuns) {
      for (let i = 0; i < run.length; i++) {
        const ch = run[i];
        if (!CJK_STOP.has(ch)) tokens.push(ch);
        if (i + 1 < run.length) {
          tokens.push(run.slice(i, i + 2));
        }
        if (i + 2 < run.length) {
          tokens.push(run.slice(i, i + 3));
        }
      }
    }
  }
  return tokens;
}

function encodeDenseVector(bodyText, anchorText, idfFn) {
  const vec = new Float32Array(VEC_DIM);
  const lowBody = String(bodyText || '').toLowerCase();
  const lowAnchor = String(anchorText || '').toLowerCase();
  const matchedConcepts = [];

  // Subspace 1 (dims 0..27): Curated STEM semantic concept space
  let conceptNormSq = 0;
  for (let c = 0; c < CONCEPT_DIMS; c++) {
    let hits = 0;
    for (const term of CONCEPT_CLUSTERS[c].terms) {
      const termWeight = term.length >= 3 ? 2.0 : 1.15;
      const bodyOcc = countOccurrences(lowBody, term, 5);
      const anchorOcc = lowAnchor ? countOccurrences(lowAnchor, term, 3) : 0;
      if (bodyOcc > 0 || anchorOcc > 0) {
        hits += (Math.log1p(bodyOcc) + 2.4 * Math.log1p(anchorOcc)) * termWeight;
      }
    }
    if (hits > 0) {
      const val = Math.log1p(hits);
      vec[c] = val;
      conceptNormSq += val * val;
      matchedConcepts.push({ label: CONCEPT_CLUSTERS[c].label, score: val });
    }
  }

  // Normalize concept subspace independently
  if (conceptNormSq > 0) {
    const cNorm = Math.sqrt(conceptNormSq);
    for (let c = 0; c < CONCEPT_DIMS; c++) vec[c] /= cNorm;
  }

  // Subspace 2 (dims 28..127): Sublinear IDF-weighted signed hash projection
  const tfMap = new Map();
  for (const tok of tokenize(bodyText)) {
    tfMap.set(tok, (tfMap.get(tok) || 0) + 1.0);
  }
  if (anchorText) {
    for (const tok of tokenize(anchorText)) {
      tfMap.set(tok, (tfMap.get(tok) || 0) + 2.5);
    }
  }

  let hashNormSq = 0;
  for (const [tok, tf] of tfMap.entries()) {
    const h = fnv1a(tok);
    const idx = CONCEPT_DIMS + (h % HASH_DIMS);
    const sign = (h & 1) === 0 ? 1 : -1;
    const w = Math.log1p(tf) * idfFn(tok) * (tok.length >= 2 ? 1.25 : 0.6);
    vec[idx] += sign * w;
  }
  for (let i = CONCEPT_DIMS; i < VEC_DIM; i++) {
    hashNormSq += vec[i] * vec[i];
  }
  if (hashNormSq > 0) {
    const hNorm = Math.sqrt(hashNormSq);
    for (let i = CONCEPT_DIMS; i < VEC_DIM; i++) vec[i] /= hNorm;
  }

  // Combine both unit subspaces with balanced energy (concept 0.78, subword 0.625)
  if (conceptNormSq > 0 && hashNormSq > 0) {
    for (let c = 0; c < CONCEPT_DIMS; c++) vec[c] *= 0.78;
    for (let i = CONCEPT_DIMS; i < VEC_DIM; i++) vec[i] *= 0.6257795;
  }

  // Final exact L2 unit normalization
  let normSq = 0;
  for (let i = 0; i < VEC_DIM; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < VEC_DIM; i++) vec[i] /= norm;

  matchedConcepts.sort((a, b) => b.score - a.score);
  return { vec, concepts: matchedConcepts.slice(0, 3).map((x) => x.label) };
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export function createHybridSearchEngine(chunks, notes, graph) {
  const degreeMap = new Map(graph.nodes.map((n) => [n.id, n.degree || 0]));

  // Pass 1: Tokenize all fields & compute DF / IDF corpus statistics
  const df = new Map();
  let totalBodyLen = 0;

  const preDocs = chunks.map((ch) => {
    const titleToks = tokenize(ch.noteTitle);
    const headToks = tokenize(ch.headingText);
    const tagToks = tokenize((ch.tags || []).join(' '));
    const bodyToks = tokenize(ch.body);
    totalBodyLen += Math.max(1, bodyToks.length);

    const makeTf = (arr) => {
      const m = new Map();
      for (const t of arr) m.set(t, (m.get(t) || 0) + 1);
      return m;
    };

    const tfTitle = makeTf(titleToks);
    const tfHead = makeTf(headToks);
    const tfTag = makeTf(tagToks);
    const tfBody = makeTf(bodyToks);

    const unique = new Set([...tfTitle.keys(), ...tfHead.keys(), ...tfTag.keys(), ...tfBody.keys()]);
    for (const u of unique) {
      df.set(u, (df.get(u) || 0) + 1);
    }

    return {
      ch,
      tfTitle,
      tfHead,
      tfTag,
      tfBody,
      bodyLen: Math.max(1, bodyToks.length),
    };
  });

  const N = Math.max(1, preDocs.length);
  const avgBodyLen = totalBodyLen / N;

  const idf = (term) => {
    const n = df.get(term) || 0;
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  };

  // Pass 2: Build 128-dim IDF-weighted dense semantic vectors & normalized formula indexes
  const docs = preDocs.map(({ ch, tfTitle, tfHead, tfTag, tfBody, bodyLen }) => {
    const anchor = `${ch.noteTitle} ${ch.headingText} ${(ch.tags || []).join(' ')}`;
    const { vec, concepts } = encodeDenseVector(
      `${ch.body} ${ch.formulas || ''}`,
      anchor,
      idf
    );
    const normFormula = normalizeFormula(`${ch.formulas || ''} ${ch.headingText}`);

    return {
      ...ch,
      tfTitle,
      tfHead,
      tfTag,
      tfBody,
      bodyLen,
      vec,
      concepts,
      normFormula,
      compactFormula: compactFormulaStr(normFormula),
      lowAll: `${ch.noteTitle} ${ch.headingText} ${ch.body}`.toLowerCase(),
      degree: degreeMap.get(ch.slug) || 0,
    };
  });

  function bm25TermScore(tf, dl, avgdl, k1 = 1.4, b = 0.65) {
    if (!tf) return 0;
    return ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * dl) / avgdl))) + 0.35;
  }

  function search(rawQuery, { mode = 'hybrid', category = 'all', limit = 12 } = {}) {
    const t0 = performance.now();
    const q = String(rawQuery || '').trim();
    const pool = category === 'all'
      ? docs
      : docs.filter((d) => {
          if (category === '资料与归档') {
            return d.category === '资料索引' || d.category === '模板' || d.category === '归档' || d.category === '导航';
          }
          return d.category === category;
        });

    if (!q) {
      const seen = new Set();
      const top = [];
      for (const n of notes) {
        if (category !== 'all') {
          const matchCat = category === '资料与归档'
            ? ['资料索引', '模板', '归档', '导航'].includes(n.category)
            : n.category === category;
          if (!matchCat) continue;
        }
        if (seen.has(n.slug)) continue;
        seen.add(n.slug);
        top.push({
          slug: n.slug,
          noteTitle: n.title,
          headingId: '',
          headingText: n.title,
          category: n.category,
          snippet: n.summary,
          scoreDisplay: '',
          channels: [],
          matchedConcepts: [],
        });
        if (top.length >= 8) break;
      }
      return { results: top, elapsedMs: performance.now() - t0, queryConcepts: [] };
    }

    const qLow = q.toLowerCase();
    const qTokens = Array.from(new Set(tokenize(q)));
    const qFormula = normalizeFormula(q);
    const qCompact = compactFormulaStr(qFormula);
    const isMathLike = /[\\^_={}'∫∑Δλμρ∠Ωωφ]|j_?\d|u_?[txc]|i_?[ls]|r_?eq|x_?[lc]|sin|cos|sh|ch/i.test(q);
    const { vec: qVec, concepts: queryConcepts } = encodeDenseVector(q, q, idf);

    // 1. Score all chunks across all 3 channels
    const scored = pool.map((d) => {
      // Channel A: Field-weighted BM25+
      let bm25 = 0;
      let hitCount = 0;
      for (const tok of qTokens) {
        const w = idf(tok);
        const sTitle = bm25TermScore(d.tfTitle.get(tok) || 0, 8, 8) * 3.0;
        const sHead = bm25TermScore(d.tfHead.get(tok) || 0, 10, 10) * 3.4;
        const sTag = bm25TermScore(d.tfTag.get(tok) || 0, 6, 6) * 2.4;
        const sBody = bm25TermScore(d.tfBody.get(tok) || 0, d.bodyLen, avgBodyLen) * 1.0;
        const termTotal = (sTitle + sHead + sTag + sBody) * w;
        if (termTotal > 0) {
          bm25 += termTotal;
          hitCount += 1;
        }
      }
      // Exact phrase boost
      if (d.lowAll.includes(qLow)) {
        bm25 += 8.0;
        if (d.headingText.toLowerCase().includes(qLow)) bm25 += 6.0;
        if (d.noteTitle.toLowerCase().includes(qLow)) bm25 += 5.0;
      }
      if (qTokens.length > 1 && hitCount > 0) {
        bm25 *= 0.7 + 0.3 * (hitCount / qTokens.length);
      }

      // Channel B: Dense 128-dim Semantic Vector Cosine Similarity
      const vecSim = Math.max(0, dot(qVec, d.vec));

      // Channel C: Normalized & Argument-Invariant Math Formula Matching
      let formulaScore = 0;
      if (qCompact.length >= 2 && d.compactFormula) {
        if (d.normFormula.includes(qFormula) || d.compactFormula.includes(qCompact)) {
          formulaScore = isMathLike ? 3.2 : 1.2;
        } else if (isMathLike) {
          const parts = qCompact
            .split(/[^a-z0-9']+/)
            .filter((p) => p.length >= 2 && /[a-z]/.test(p));
          let fHits = 0;
          for (const p of parts) {
            if (d.compactFormula.includes(p)) fHits++;
          }
          if (parts.length && fHits > 0) {
            formulaScore = (fHits / parts.length) * 1.5;
          }
        }
      }

      return { doc: d, bm25, vecSim, formulaScore };
    });

    // 2. Build rankings for Reciprocal Rank Fusion (RRF)
    const bm25Ranked = scored.filter((x) => x.bm25 > 0.25).sort((a, b) => b.bm25 - a.bm25);
    const vecRanked = scored.filter((x) => x.vecSim > 0.16).sort((a, b) => b.vecSim - a.vecSim);
    const formulaRanked = scored.filter((x) => x.formulaScore >= 0.65).sort((a, b) => b.formulaScore - a.formulaScore);

    const rankMap = (arr) => {
      const m = new Map();
      arr.forEach((item, i) => m.set(item.doc.id, i + 1));
      return m;
    };

    const rBM25 = rankMap(bm25Ranked);
    const rVec = rankMap(vecRanked);
    const rFormula = rankMap(formulaRanked);
    const K = 32;

    const fused = [];
    for (const item of scored) {
      const id = item.doc.id;
      const rb = rBM25.get(id);
      const rv = rVec.get(id);
      const rf = rFormula.get(id);

      let finalScore = 0;
      const channels = [];

      if (mode === 'lexical') {
        if (!rb && !rf) continue;
        finalScore = (rb ? 1 / (K + rb) : 0) + (rf ? 0.6 / (K + rf) : 0);
        if (rb) channels.push('词法');
        if (rf) channels.push('公式');
      } else if (mode === 'semantic') {
        if (!rv) continue;
        finalScore = item.vecSim;
        channels.push('语义');
      } else {
        if (!rb && !rv && !rf) continue;
        const wLex = isMathLike ? 0.34 : 0.46;
        const wVec = isMathLike ? 0.24 : 0.44;
        const wForm = isMathLike ? 0.42 : 0.10;
        finalScore =
          (rb ? wLex / (K + rb) : 0) +
          (rv ? wVec / (K + rv) : 0) +
          (rf ? wForm / (K + rf) : 0);
        // Exact formula boost in hybrid mode so verbatim formula hits always surface at top
        if (item.formulaScore >= 3.0) finalScore *= 1.35;
        // Subtle graph centrality tie-breaker (max +3%)
        finalScore *= 1 + Math.min(0.03, item.doc.degree * 0.0025);

        if (rb) channels.push('词法');
        if (rv && item.vecSim >= 0.28) channels.push('语义');
        if (rf) channels.push('公式');
        if (!channels.length && rv) channels.push('语义');
      }

      fused.push({ ...item, finalScore, channels });
    }

    fused.sort((a, b) => b.finalScore - a.finalScore);
    const maxScore = fused[0]?.finalScore || 1;

    // Limit to max 2 sections per note so results stay diverse across courses & atomic cards
    const perNoteCount = new Map();
    const results = [];

    for (const item of fused) {
      const d = item.doc;
      const cnt = perNoteCount.get(d.slug) || 0;
      if (cnt >= 2) continue;
      perNoteCount.set(d.slug, cnt + 1);

      // Build smart snippet around best keyword match
      let snippet = d.body.slice(0, 110);
      const exactPos = d.body.toLowerCase().indexOf(qLow);
      let matchPos = exactPos;
      if (matchPos < 0) {
        for (const tok of qTokens) {
          if (tok.length >= 2) {
            const p = d.body.toLowerCase().indexOf(tok);
            if (p >= 0) {
              matchPos = p;
              break;
            }
          }
        }
      }
      if (matchPos > 20) {
        const start = Math.max(0, matchPos - 26);
        snippet = (start > 0 ? '…' : '') + d.body.slice(start, start + 115);
      }
      if (d.body.length > 115 && !snippet.endsWith('…')) snippet += '…';

      const pct = mode === 'semantic'
        ? Math.min(99, Math.round(item.vecSim * 100))
        : Math.min(99, Math.max(35, Math.round((item.finalScore / maxScore) * 98)));

      const sharedConcepts = d.concepts.filter((c) => queryConcepts.includes(c));

      results.push({
        slug: d.slug,
        noteTitle: d.noteTitle,
        headingId: d.headingId,
        headingText: d.headingText,
        category: d.category,
        snippet,
        scoreDisplay: mode === 'semantic' ? `COS ${pct}%` : mode === 'lexical' ? `BM25 ${pct}%` : `RRF ${pct}%`,
        channels: item.channels,
        matchedConcepts: sharedConcepts.length ? sharedConcepts : (item.channels.includes('语义') ? d.concepts.slice(0, 2) : []),
        highlightTerms: [q, ...qTokens.filter((t) => t.length >= 2)].slice(0, 5),
      });

      if (results.length >= limit) break;
    }

    return {
      results,
      elapsedMs: performance.now() - t0,
      queryConcepts,
    };
  }

  return { search, chunkCount: docs.length, dim: VEC_DIM };
}
