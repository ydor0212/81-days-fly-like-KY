import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/coach/analyze', async (req, res) => {
    try {
      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
        });
      }

      const {
        language = 'zh',
        windowDays = 14,
        userFeedback = '',
        selectedPhase = 1,
        profile,
        summaryStats,
        recentWorkouts = [],
        recentRecovery = [],
        recentMetrics = [],
      } = req.body ?? {};

      const isZh = language === 'zh';

      const systemInstruction = isZh
        ? [
            '你是 Rimline 篮球专项体能与运动康复主教练（精通力量举 RIR/Epley-Brzycki 1RM 推算、Wisløff/Suchomel 相对力量与纵跳转化、Askling 腘绳肌离心康复协议及法国反差 PAP 周期安排）。',
            '运动员固定每周四练纯健身房结构：周一=上肢日（卧推/引体/推举/抗旋核心），周二=下肢力量日（波浪深蹲/保加利亚蹲/RDL），周四=下肢增强式爆发日（高箱跳/深跳/法国反差/核心），周六=下肢离心康复+上肢小肌群辅助日。',
            '所有动作严格归类为四大项：下肢力量、增强式、上肢/辅助、核心。',
            '你的任务：',
            '1) 严格区分上肢日与下肢日反馈，绝不混为一谈；结合最近训练负重、组数、RIR、杠铃速度体感、RPE、腘绳肌痛感、晨僵、睡眠、蛋白质及用户的每日/每周主观反馈，精准推算当前的深蹲 1RM 与卧推 1RM（并给出趋势）。',
            '2) 评估运动员当前整体及上下肢独立准备度状态，严守安全红线（腘绳肌痛感 >= 2 必须保守控量与保护冲刺上限；起立掉速或 RIR <= 0 必须减载或稳住重量；状态轻快无痛且 RIR >= 2 可小幅渐进 +2.5kg 或微调组数）。',
            '3) 给出 2 到 4 条可直接落地到软件里的具体课表/参数调整建议（actionableAdjustments），每条建议必须准确指定 targetType、phaseNumber、dayKey 与 drillMatchKeyword（如“深蹲”“卧推”“引体”“RDL”“箱跳”“保加利亚”等），让用户点击一键应用就能真实改写课表或档案指标。',
            '所有中文文案必须浅显明了、专业直接、无废话。',
          ].join('\n')
        : [
            'You are the Rimline Head Basketball S&C and Rehab Coach (expert in RIR-adjusted Epley/Brzycki 1RM estimation, vertical-jump relative strength models, Askling hamstring rehab, and French Contrast PAP).',
            'Athlete weekly gym split: Mon = Upper Day (Bench, Pull-Ups, Press, Anti-Rotation Core); Tue = Lower Strength Day (Wave Squat, Bulgarian Split Squat, RDL); Thu = Lower Plyo Day (Box/Depth Jumps or French Contrast + Core); Sat = Lower Eccentric Rehab + Upper Small Muscles.',
            'Strictly separate Upper vs Lower diagnostics and categorize drills into: Lower Strength, Plyometrics, Upper/Accessory, Core.',
            'Estimate Squat 1RM and Bench 1RM from recent loads/RIR/velocity/feedback, assess readiness & hamstring pain gate, and output 2–4 concrete app-applicable adjustments.',
          ].join('\n');

      const promptPayload = {
        windowDays,
        selectedPhase,
        athleteProfile: profile,
        splitSummary: summaryStats,
        userDailyOrWeeklyFeedback: userFeedback || (isZh ? '无额外文字反馈，请按近期客观数据推演' : 'No extra note; analyze logged telemetry.'),
        recentWorkouts: Array.isArray(recentWorkouts) ? recentWorkouts.slice(0, 14) : [],
        recentRecovery: Array.isArray(recentRecovery) ? recentRecovery.slice(0, 10) : [],
        recentMetrics: Array.isArray(recentMetrics) ? recentMetrics.slice(0, 8) : [],
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Please analyze this basketball athlete's training logs, recovery check-ins, and feedback, then return the structured JSON diagnosis and concrete training adjustments:\n\n${JSON.stringify(promptPayload, null, 2)}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              thinkingSummary: {
                type: Type.STRING,
                description: 'Clear 2-4 sentence coaching reasoning synthesizing recent upper/lower loads, RIR, pain gate, sleep, and user feedback.',
              },
              estimated1Rm: {
                type: Type.OBJECT,
                properties: {
                  squatKg: { type: Type.NUMBER, description: 'Estimated current barbell back squat 1RM in kg (40-300).' },
                  benchKg: { type: Type.NUMBER, description: 'Estimated current barbell bench press 1RM in kg (30-200).' },
                  squatTrend: { type: Type.STRING, description: 'One of: up, stable, fatigue_dip' },
                  benchTrend: { type: Type.STRING, description: 'One of: up, stable, fatigue_dip' },
                  rationale: { type: Type.STRING, description: 'Concise explanation of how 1RM was estimated from recent sets/RIR/velocity.' },
                },
                required: ['squatKg', 'benchKg', 'squatTrend', 'benchTrend', 'rationale'],
              },
              readinessAssessment: {
                type: Type.OBJECT,
                properties: {
                  status: { type: Type.STRING, description: 'One of: peak, ready, caution, deload' },
                  headline: { type: Type.STRING, description: 'Short direct readiness verdict.' },
                  lowerBodyStatus: { type: Type.STRING, description: 'Lower-body strength, plyo elasticity, and hamstring status.' },
                  upperBodyStatus: { type: Type.STRING, description: 'Upper-body push/pull fatigue and contact strength status.' },
                  coreAndPlyoNote: { type: Type.STRING, description: 'Assessment of core stability & plyometric load balance.' },
                  recommendedSprintCapPct: { type: Type.INTEGER, description: 'Safe sprint cap percentage between 60 and 100.' },
                },
                required: [
                  'status',
                  'headline',
                  'lowerBodyStatus',
                  'upperBodyStatus',
                  'coreAndPlyoNote',
                  'recommendedSprintCapPct',
                ],
              },
              actionableAdjustments: {
                type: Type.ARRAY,
                description: '2 to 4 concrete training adjustments that can be applied directly to the athlete schedule or profile.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING, description: 'Short plain-language action title.' },
                    reason: { type: Type.STRING, description: 'Why this adjustment helps right now.' },
                    category: { type: Type.STRING, description: 'One of: lower_strength, plyo, upper_accessory, core, recovery' },
                    targetType: { type: Type.STRING, description: 'One of: gym_drill, profile_metrics' },
                    phaseNumber: { type: Type.INTEGER, description: '1, 2, or 3' },
                    dayKey: { type: Type.STRING, description: 'One of: mon, tue, thu, sat' },
                    drillMatchKeyword: {
                      type: Type.STRING,
                      description: 'Keyword matching an exercise on that day (e.g., 深蹲, 卧推, 引体, 保加利亚, RDL, 箱跳, 抗旋, Askling).',
                    },
                    recommendedLoadKg: { type: Type.NUMBER, description: 'Optional updated working load in kg (0 if bodyweight/unchanged).' },
                    recommendedSets: { type: Type.INTEGER, description: 'Optional updated set count (1-10, 0 if unchanged).' },
                    recommendedReps: { type: Type.STRING, description: 'Optional updated reps string (empty string if unchanged).' },
                    recommendedSquat1RmKg: { type: Type.NUMBER, description: 'For profile_metrics: updated squat 1RM kg (0 if unchanged).' },
                    recommendedBench5x5Kg: { type: Type.NUMBER, description: 'For profile_metrics: updated bench 5x5 kg (0 if unchanged).' },
                    recommendedSprintCapPct: { type: Type.INTEGER, description: 'For profile_metrics: updated sprint cap 60-100 (0 if unchanged).' },
                  },
                  required: [
                    'id',
                    'title',
                    'reason',
                    'category',
                    'targetType',
                    'phaseNumber',
                    'dayKey',
                    'drillMatchKeyword',
                  ],
                },
              },
            },
            required: ['thinkingSummary', 'estimated1Rm', 'readinessAssessment', 'actionableAdjustments'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        return res.status(502).json({
          error: 'Model returned an empty response. Please try again.',
        });
      }

      const parsed = JSON.parse(rawText);
      return res.json({
        generatedAt: new Date().toISOString(),
        model: 'gemini-4-hydrogen',
        analysis: parsed,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('AI Coach analysis error:', message);
      return res.status(500).json({
        error: message || 'Failed to generate AI coaching analysis.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rimline server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
