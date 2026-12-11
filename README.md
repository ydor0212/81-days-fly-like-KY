# Rimline — 篮球专项弹跳与竞技表现训练系统
### Rimline — Science-Backed Basketball Performance, Vertical Jump & Rehab Platform

![React 19](https://img.shields.io/badge/React-19-0F172A?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-0F172A?style=flat-square)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-EA580C?style=flat-square)
![Firebase](https://img.shields.io/badge/Firebase-Auth_%26_Firestore-EA580C?style=flat-square)
![Vite](https://img.shields.io/badge/Vite-8-0F172A?style=flat-square)
![Bilingual](https://img.shields.io/badge/UI-中文_%2F_English-16A34A?style=flat-square)

> **一句话定位 | One-Liner**
>
> **中文**：面向实战篮球运动员的科学化周期训练与竞技表现追踪系统，将纯健身房力量/爆发/康复周期与独立球场自主训练解耦，支持动作自由定制、打卡自动反馈与 1RM / 弹跳高度 / 极限摸高的实时生物力学推演。
>
> **English**: A science-backed basketball performance & vertical jump training platform separating periodized gym strength/rehab from on-demand court work, complete with customizable workouts and real-time 1RM, vertical jump, and max-touch projections.

---

## 目录 | Table of Contents

1. [项目简介 | Project Overview](#1-项目简介--project-overview)
2. [背景痛点与设计原则 | Problem Statement & Core Principles](#2-背景痛点与设计原则--problem-statement--core-principles)
3. [五大核心功能模块 | Five Core Modules](#3-五大核心功能模块--five-core-modules)
4. [运动科学理论与数学预测模型 | Sports Science & Mathematical Models](#4-运动科学理论与数学预测模型--sports-science--mathematical-models)
5. [三阶段训练矩阵与红线纪律 | 3-Phase Matrix & Execution Red Lines](#5-三阶段训练矩阵与红线纪律--3-phase-matrix--execution-red-lines)
6. [技术栈与系统架构 | Tech Stack & System Architecture](#6-技术栈与系统架构--tech-stack--system-architecture)
7. [数据持久化与云端安全规则 | Persistence & Firebase Security](#7-数据持久化与云端安全规则--persistence--firebase-security)
8. [本地运行、校验与部署 | Quick Start & Deployment](#8-本地运行校验与部署--quick-start--deployment)

---

## 1. 项目简介 | Project Overview

**简体中文**

**Rimline** 是一套围绕 **2026.12.10 – 2027.02.15** 完整备赛周期打造的篮球体能与表现管理 Web 应用。系统针对 **181 cm / 77 kg → 80 kg 增重对抗、历史 70 kg 时期 315 cm 摸高突破至 325 cm 实战扣篮、以及腘绳肌拉伤后恢复期** 等真实约束量身构建：

- **双轨彻底分离**：健身房（每周四练：周一/周二/周四/周六）100% 专注力量、增强式爆发与离心康复；篮球训练独立置于「篮球自主练」模块，不绑定固定周几，严格遵守 1 月 20 日前不安排一天两练的恢复原则。
- **个性化自由定制**：在严谨周期框架之上，用户可在任意一天自主移除不适合/缺器械的动作、增减组数与次数/负重，或添加自定义动作（内置常用器械替代模板），修改即时同步至打卡页与云端。
- **数据闭环与科学预测**：每次打卡的负重、保留余力（RIR）、起立速度体感与腘绳肌痛感均自动反馈至「进度与康复」模块，实时驱动运动科学方程计算当前与周期末预期达到的 **深蹲 1RM、原地纵跳（CMJ）、助跑最大弹跳、极限摸高与 Sayers 峰值机械功率**。

**English**

**Rimline** is a personalized basketball performance web application engineered around a structured 10-week macrocycle (**Dec 10, 2026 – Feb 15, 2027**) for an athlete progressing from **77 kg to 80 kg lean physicality**, rebuilding from a **hamstring strain**, and pushing past a prior **315 cm (@ 70 kg)** rim touch toward **325 cm (+20 cm over a 3.05 m regulation rim)**:

- **Strict Gym vs. Court Separation**: A 100% pure 4-day gym split (Mon/Tue/Thu/Sat) is decoupled from a flexible, standalone Basketball Court Hub—respecting separate venues and a strict no-two-a-days rule before Jan 20.
- **Full Workout Personalization**: Athletes can add custom exercises, remove unavailable movements, and adjust sets, reps, and target loads directly within any phase/day, with instant synchronization across the session runner and cloud storage.
- **Closed-Loop Sports-Science Telemetry**: Every logged gym session (loads, RIR, bar velocity feel, completed volume, and hamstring pain) automatically feeds into the Progress & Rehab Lab to dynamically forecast **Squat 1RM, Standing CMJ, Approach Vertical, Max Touch Height, and Sayers Peak Power (W)**.

---

## 2. 背景痛点与设计原则 | Problem Statement & Core Principles

| 维度 / Dimension | 真实训练痛点 / Real-World Constraint | Rimline 解决方案 / Architectural Solution |
| :--- | :--- | :--- |
| **场地与时间约束**<br>Venue & Schedule | 健身房内无篮球场，且 1 月 20 日前无精力一天两练。<br>Gym and court are separate venues; no two-a-days before Jan 20. | 建立**健身房周期**与**篮球自主练**双轨独立导航；球场训练不绑周几，按空闲与腿部疲劳度随选随打。<br>Decoupled Gym vs. Court tracks with fatigue-aware on-demand court modules. |
| **伤病恢复风险**<br>Injury Recovery | 腘绳肌拉伤后可单脚抓框但不敢全力冲刺，盲目冲大重量或冲刺易二次拉伤。<br>Post-hamstring tear athlete can grab rim but hesitates at 100% sprint. | 引入**疼痛门控（Pain Gate）**与分级冲刺上限（75% → 100%），打卡痛感 ≥ 2/10 自动预警并动态回调冲刺上限。<br>Automated Pain Gate dynamically adjusts safe sprint caps (75% → 100%). |
| **器械与个体差异**<br>Equipment Variance | 固定静态课表在健身房缺器械或当日疲劳时难以照搬。<br>Rigid static plans fail when machines are busy or fatigue fluctuates. | 周期页与打卡页均内置**动作加减、组数步进与自定义分类**，自定义组数同步计入科学预测模型。<br>Inline add/remove drills & set steppers synced directly to the projection engine. |
| **力量向弹跳转化黑盒**<br>Strength-to-Jump Gap | 增重至 80 kg 容易拖累相对力量，难以判断力量/爆发进度是否足以摸到 325 cm。<br>Bulking to 80 kg adds mass; hard to quantify net vertical payoff. | 内置公开透明的 **SCI 生物力学模型**，拆解力量、弹性、冲刺解锁与体重抵消四项净增量。<br>Transparent 4-factor biomechanical decomposition & interactive simulator. |

---

## 3. 五大核心功能模块 | Five Core Modules

### ① 训练总览 | Overview Dashboard
- **中文**：顶部英雄区呈现 2027.02.15 冲刺倒计时与 325 cm / 80 kg 目标基准；4 栏核心 KPI 实时展示当前与预测摸高、体重推进、深蹲 1RM（当前 → 预期）与腘绳肌冲刺上限；中段以双轨卡片明确区分「纯健身房四练」与「篮球自主练」入口，底部常驻速度/痛感/营养红线。
- **English**: Dual-track command center featuring countdown telemetry, live Current-to-Projected Touch & 1RM KPIs, immediate next-session shortcuts (Saturday Askling Rehab & Tuesday Wave Squat), standalone Court Hub card, and macrocycle execution red lines.

### ② 健身房周期 | Gym Plan (3-Phase × 4-Day Matrix & Customization)
- **中文**：
  - 交互式 **3 阶段 × 4 日周期矩阵**（周一上肢对抗 / 周二下肢最大肌力 / 周四增强式爆发 / 周六腘绳肌康复），任意已自调日期自动标注 `已自调`。
  - 专属 **10 次周二波浪深蹲序列条**（起始基准 `110 kg 3×3` → 下周二 `105 kg 4×4` → `110 kg 4×3` → `112.5 kg 3×2` → `100 kg 3×4` 波谷减载 → 阶段二 `110–130 kg+` → 阶段三低量高速维持）。
  - **自主动作编辑器**：支持一键进入编辑模式，对任意动作执行 `+/-` 调整组数（1–12 组）、修改次数与目标负重、移除默认动作（支持一键恢复）、添加自定义动作（支持腿举机、六角杠硬拉、单腿跳箱、器械腿弯举等常用一键替代模板）并还原默认课表。
- **English**:
  - Interactive 3-Phase × 4-Day pure gym matrix with `Edited` indicators on personalized days.
  - 10-session Tuesday wave-loaded squat progression strip with built-in deload troughs and velocity caps.
  - Full inline drill customizer: add custom exercises (categorized into Strength, Plyo/Contrast, Rehab, or Accessory for model attribution), remove/restore default drills, adjust sets/reps/loads, or reset to defaults.

### ③ 健身房打卡 | Gym Session Runner
- **中文**：
  - 自动载入当日个性化课表，支持训练现场临时加减组数、增删动作与修改实际负重。
  - **双模式组间倒计时器**：勾选完成组即自动启动倒计时，一键切换 `15s（法国反差动作间）`、`60s`、`2m`、`3m（波浪深蹲）`、`4.5m（PAP 大组间满休）`。
  - **实时 e1RM 预览与红线核验**：输入本次负重、保留余力（RIR）与起立速度勾选后，顶部实时显示本课推算深蹲 1RM；保存打卡后自动将力量/爆发/康复完成量与痛感同步反馈至「进度与康复」。
- **English**:
  - Live workout runner synced with custom plans, supporting on-the-fly set adjustments and drill additions.
  - Dual-mode circular SVG rest timer supporting both `15s` French Contrast intra-set transitions and `4.5m` inter-set PAP recovery.
  - Live RIR-adjusted 1RM preview and automatic post-session feedback propagation to athlete profile & rehab readiness.

### ④ 篮球自主练 | Standalone Basketball Court Hub
- **中文**：
  - 不绑定固定周几，提供 4 套独立球场模块：**模块 A 比赛节奏投篮效率**（低冲击·深蹲次日首选）、**模块 B 80 kg 篮下对抗终结与造空间**（中负荷）、**模块 C 助跑起跳与扣篮专项**（高冲击·距深蹲/深跳 ≥ 48h）、**模块 D 零冲击手感与主动恢复**。
  - **疲劳感知选课建议**：自动读取最近一次健身房打卡，若刚完成下肢重负荷，智能提示优先选择低/零冲击球场模块。
  - **交互式 6 区半场 SVG 投篮记录仪**：点击左底角、左翼 45°、弧顶、右翼 45°、右底角与篮下对抗区实时记录命中/打铁、撤销上一球，并自动计算总命中率 `FG%` 与有效命中率 `eFG%`。
- **English**:
  - Flexible, non-fixed-weekday court hub featuring 4 impact-graded modules (Game-Speed Shooting, 80 kg Contact Finishing, Approach/Dunk Mechanics, and Zero-Impact Touch).
  - Fatigue-aware pairing banner analyzing the latest gym workout to prevent CNS/leg overload.
  - Interactive 6-zone half-court SVG shot tracker computing live `FG%` and `eFG%` with instant undo and cloud logging.

### ⑤ 进度与康复预测实验室 | Progress, Rehab & Scientific Forecast Lab
- **中文**：
  - **科学预测仪表盘**：并排呈现 `当前 → 周期末预期` 四大核心指标（深蹲 1RM、原地纵跳 CMJ & Sayers 峰值功率、助跑最大弹跳、极限助跑摸高与超篮筐净空高度）。
  - **交互式参数推演器（What-If Simulator）**：可校准个人真实站立摸高（默认 235 cm），动态拖动后续力量课次、爆发课次、目标体重与冲刺恢复上限，实时查看预测曲线变化。
  - **实时训练 → 康复瓶颈诊断**：自动识别当前限制因子（腘绳肌痛感门控 / 增强式转化不足 / 相对力量缺口 / 均衡推进）并给出针对性建议。
  - **完整记录体系**：实测摸高 SVG 折线图（标示 305 篮筐 / 315 历史 / 325 目标参考线）、RIR 复合 1RM 快捷换算器、摸高与体能测试录入、每日腘绳肌疼痛门控打卡、双轨分栏历史档案（健身房 / 球场自主 / 6 区投篮 / 摸高力量 / 恢复）以及可折叠 **SCI 文献速查库**。
- **English**:
  - Live sports-science dashboard displaying Current vs. Projected Squat 1RM, Standing CMJ, Approach Vertical, Max Touch Height, rim clearance, and Sayers Peak Power (W).
  - Interactive What-If Simulator (standing reach calibration + remaining strength/plyo/weight/sprint sliders).
  - Automated bottleneck diagnosis, SVG touch trajectory chart, quick RIR 1RM calculator, daily pain gate check-in, dual-track history archive, and collapsible SCI literature reference.

---

## 4. 运动科学理论与数学预测模型 | Sports Science & Mathematical Models

Rimline 拒绝黑盒估算，所有预测结果均基于同行评审运动科学公式并公开可验证：
Rimline uses transparent, peer-reviewed sports-science equations rather than opaque heuristics:

### 4.1 RIR 复合 1RM 估算模型 | Composite RIR-Adjusted 1RM (Epley + Brzycki + Zourdos)

$$
\text{EffectiveReps} = \text{reps} + \text{RIR}_{\text{adj}}
$$

$$
\text{1RM}_{\text{Epley}} = W \times \left(1 + \frac{\text{EffectiveReps}}{30}\right), \qquad
\text{1RM}_{\text{Brzycki}} = W \times \frac{36}{37 - \text{EffectiveReps}}
$$

$$
\widehat{\text{1RM}} = 0.5 \times \left(\text{1RM}_{\text{Epley}} + \text{1RM}_{\text{Brzycki}}\right)
$$

- **中文说明**：当起立速度变慢（未勾选「起立速度轻快」）时，模型自动将有效余力下修 $\text{RIR}_{\text{adj}} = \max(0, \text{RIR} - 1)$ 以防止虚高估算。以初始基准 `110 kg × 3 次（约 1 RIR）` 代入：$\text{Epley} = 124.7\text{ kg}$，$\text{Brzycki} = 120.0\text{ kg}$，复合估值 $\approx 122.3\text{ kg}$。
- **English**: Incorporates bar-velocity feedback ($\text{RIR}_{\text{adj}} = \max(0, \text{RIR}-1)$ if bar speed slows). For the athlete's `110 kg × 3 @ ~1 RIR` baseline, composite $\widehat{\text{1RM}} \approx 122.3\text{ kg}$.

### 4.2 相对力量、增强式弹性与冲刺解锁模型 | Vertical Jump & Max Touch Decomposition

| 力学增量因子 / Factor | 文献依据 / Scientific Basis | 模型逻辑 / Formula Mechanism |
| :--- | :--- | :--- |
| **① 下肢相对力量增量**<br>Relative Strength Impulse | Wisløff et al. (2004, *BJSM*);<br>Suchomel et al. (2016, *Sports Med*) | 结合波浪深蹲完成率、痛感折扣与渐进适应率推演周期末 1RM；每提升 $+1.0\times\text{BW}$ 相对深蹲力量，在恒定体重下映射约 $+26.5\text{ cm}$ 垂直起跳冲量。<br>Maps progressive wave-squat relative strength gain ($\Delta\text{1RM}/\text{BW}$) to vertical impulse (~26.5 cm per +1.0× BW). |
| **② 增强式与法国反差 RFD**<br>Plyo & French Contrast RFD | Cormier et al. (2020, *Sports Med*);<br>Cal Dietz Triphasic / PAP | 统计已打卡及计划内的高箱跳、30 cm 深跳与阶段三法国反差 PAP 循环，叠加弹性发力率（RFD）转化收益（上限封顶 $+5.8\text{ cm}$）。<br>Quantifies reactive stiffness & PAP velocity conversion from logged/planned plyo & contrast blocks (capped at +5.8 cm). |
| **③ 腘绳肌冲刺解锁转化**<br>Hamstring Sprint Transfer | Askling et al. (2013, *BJSM*) | 助跑弹跳与原地 CMJ 的转换倍率随安全冲刺上限（`75% → 100%`）由 `1.245×` 线性解锁至 `1.345×`，释放倒数第二步制动转化。<br>Scales CMJ-to-Approach multiplier from `1.245×` (75% cautious cap) to `1.345×` (100% cleared sprint). |
| **④ 增重至 80 kg 负荷抵消**<br>Lean Mass Offset | 经典动量-重力约束<br>Gravitational Load Scaling | 体重由 77 kg 增至 80 kg 产生约 $-0.85\text{ cm/kg}$ 净重抵消，倒逼下肢力量增速高于体重增速。<br>Accounts for ~`-0.85 cm/kg` gravitational penalty when bulking toward 80 kg. |

### 4.3 峰值机械功率方程 | Sayers Peak Anaerobic Jump Power (1999, *MSSE*)

$$
\text{Peak Power (W)} = 60.7 \times \text{CMJ (cm)} + 45.3 \times \text{BodyWeight (kg)} - 2055
$$

### 4.4 基准至周期末实算校验 | Worked Athlete Calibration Example

- **当前基准（2026.12.10）**：身高 `181 cm` · 站立摸高 `235 cm` · 体重 `77 kg` · 深蹲 1RM `120–122 kg` (`1.56× BW`) · 冲刺上限 `75%` → 原地 CMJ `~57 cm` · 助跑弹跳 `~71 cm` · 极限摸高 `~306 cm`（贴合“可单脚抓 305 cm 框但不敢全速冲刺”的真实状态）。
- **周期预期（2027.02.15）**：稳控 `80 kg` · 波浪深蹲 1RM 预期 `~140–145 kg` (`1.75–1.81× BW`) · 冲刺恢复 `100%` → 原地 CMJ `~67–69 cm` · 助跑弹跳 `~90–92 cm` · 极限摸高 `~325–327 cm`（超标准篮筐 `+20 cm` 以上）。

---

## 5. 三阶段训练矩阵与红线纪律 | 3-Phase Matrix & Execution Red Lines

| 阶段 / Phase | 日期 / Dates | 体重 / Mass | 冲刺上限 / Sprint | 周一·上肢 / Mon | 周二·力量 / Tue | 周四·爆发 / Thu | 周六·康复 / Sat |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **阶段 1**<br>Phase 1 | 12.10 – 12.31 | 77.0 → 78.2 kg | 75% → 85% | 卧推 5×5<br>引体 4×8 + 抗旋 | 波浪深蹲<br>`105kg 4×4` 起 + 5s离心 | 高箱跳 4×5<br>倒退跑 | Askling 离心<br>上肢小肌群 |
| **阶段 2**<br>Phase 2 | 01.01 – 01.24 | 78.2 → 79.6 kg | 85% → 95% | 大重量推拉<br>核心抗旋 | 01.05 `100kg 3×4` 缓冲<br>冲击 `110–130 kg+` | 30 cm 深跳<br>极速反弹 | 北欧弯举<br>渐进冲刺 |
| **阶段 3**<br>Phase 3 | 01.25 – 02.15 | 79.6 → 80.0 kg | 95% → 100% | 爆发推举<br>对抗核心 | 低量高速<br>维持最大力 | **法国反差**<br>4 组 PAP 循环 | 神经激活<br>球场实战扣篮 (1.20后) |

**三大全周期硬性红线 | Three Non-Negotiable Red Lines**
1. **速度与余力红线 | Velocity & RIR Cap**：所有力量组保留 **1–3 次余力（RIR）**，绝不做力竭；起立速度明显变慢立即停止加组。
2. **腘绳肌痛感红线 | Hamstring Pain Red Line**：允许正常酸胀，一旦出现**点状刺痛或拉扯感**立刻停止当日跳跃与大重量负重。
3. **80 kg 营养硬指标 | 80 kg Lean Mass Fuel**：每日热量盈余 **+300–400 kcal**，蛋白质 **160–180 g/天**，控制周增重约 **0.3 kg**。

---

## 6. 技术栈与系统架构 | Tech Stack & System Architecture

**核心技术栈 | Core Stack**
- **Frontend**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + Lucide Icons
- **Visualization**: 原生响应式 SVG（半场 6 区投篮图、实测摸高折线图、环形双模式倒计时）
- **Persistence & Auth**: Browser `localStorage`（离线零延迟优先）+ Firebase Authentication (Google Sign-In) + Cloud Firestore

```
┌─────────────────────────────────────────────────────────────────────────┐
│                   Rimline Frontend UI / 前端交互层                       │
│ ┌──────────┐ ┌───────────┐ ┌───────────┐ ┌───────────┐ ┌─────────────┐ │
│ │ Overview │ │ Gym Plan  │ │ Gym Log   │ │ Court Hub │ │  Progress   │ │
│ │  总览    │ │ 健身房周期 │ │ 健身房打卡 │ │ 篮球自主练 │ │ 进度与康复  │ │
│ └────┬─────┘ └─────┬─────┘ └─────┬─────┘ └─────┬─────┘ └──────┬──────┘ │
└──────┼─────────────┼─────────────┼─────────────┼──────────────┼────────┘
       │             │ Add/Remove  │ Sets/Load/  │ Free-Day Log │ Touch/Pain
       │             │ Drills/Sets │ RIR/Pain    │ 6-Zone eFG%  │ Simulator
       ▼             ▼             ▼             ▼              ▼
┌─────────────────────────────────────────────────────────────────────────┐
│            Client Sports-Science & State Engine / 客户端核心引擎         │
│  • Custom Plan Merger / 自定义课表合并器（基础周期 + 个性化增删改）       │
│  • Scientific Projection / 科学预测（RIR 1RM · 纵跳 · 摸高 · Sayers W）  │
│  • Pain Gate Feedback / 疼痛门控闭环（自动联动冲刺上限与康复诊断）        │
└───────────────────┬────────────────────────────────────┬────────────────┘
                    │ Offline-First / 离线即时读写        │ Google Sync / 云同步
                    ▼                                    ▼
      ┌───────────────────────────┐        ┌─────────────────────────────┐
      │   Browser localStorage    │        │  Firebase Auth + Firestore  │
      │  本地优先零延迟持久化       │        │  用户隔离 · 严格规则字段校验  │
      └───────────────────────────┘        └─────────────────────────────┘
```

---

## 7. 数据持久化与云端安全规则 | Persistence & Firebase Security

**本地优先 + 云端同步 | Offline-First with Cloud Sync**
- **中文**：未登录时全部数据实时持久化于浏览器 `localStorage`，零门槛即开即用；登录 Google 账号后自动与 Firestore 双向同步。
- **English**: Works out of the box with zero-latency `localStorage`; signing in with Google unlocks multi-device Firestore synchronization.

| Firestore 路径 / Collection Path | 数据实体 / Entity | 核心字段与安全边界 / Scope & Validation |
| :--- | :--- | :--- |
| `/users/{userId}` | `AthleteProfile` | 身高、体重、站立摸高、深蹲/卧推/引体基准、冲刺上限、语言偏好（仅所有者可读写）。<br>Biometrics, strength baselines, sprint cap & language (owner-only). |
| `/users/{userId}/workoutLogs/{logId}` | `WorkoutLog` | 双轨训练打卡（以 `[健身房]` / `[球场自主]` 区分）、完成组数、负重、RPE、痛感与结构化反馈标签。<br>Gym & standalone court check-ins with telemetry tags. |
| `/users/{userId}/shootingLogs/{logId}` | `ShootingLog` | 6 区命中/出手数、总 `FG%` 与 `eFG%`（规则强制校验 `made <= att`）。<br>6-zone shot stats with strict `made <= att` validation. |
| `/users/{userId}/metricLogs/{logId}` | `MetricLog` | 实测摸高、空腹体重、起跳方式与推算力量测试历史。<br>Measured touch height, bodyweight & strength test history. |
| `/users/{userId}/recoveryLogs/{logId}` | `RecoveryLog` | 腘绳肌痛感、晨僵、髌腱/跟腱酸痛、睡眠、蛋白质与就绪状态。<br>Daily pain gate, tendon soreness, sleep, protein & readiness. |
| `/users/{userId}/customGymPlans/{planKey}` | `CustomGymPlan` | 按阶段与训练日（`p1_mon` – `p3_sat`）保存个性化动作增删与组数调整（上限 8000 字符校验）。<br>Per-day custom drill additions, removals & set adjustments. |

> **安全机制 | Security Posture**
> - 默认全局拒绝（Default Deny），所有文档强制 `request.auth.uid == userId` 且验证 `email_verified`；
> - 严格字段白名单（`hasOnly`）、数据类型与数值上下限校验、服务端时间戳（`request.time`）强制约束；
> - 安全规则通过 `@firebase/eslint-plugin-security-rules` 静态审计。

---

## 8. 本地运行、校验与部署 | Quick Start & Deployment

### 环境要求 | Prerequisites
- **Node.js** `>= 20.x`
- **npm** `>= 10.x`

### 1. 安装依赖 | Install Dependencies
```bash
npm install
```

### 2. 配置环境变量与 Firebase | Environment & Firebase Setup
参考根目录 `.env.example` 配置运行环境变量（切勿将真实密钥提交至 Git 仓库），如需连接你自己的 Firebase 项目，请在 Firebase Console 启用 **Google Authentication** 与 **Cloud Firestore** 并部署根目录 `firestore.rules`。

Copy `.env.example` as needed (never commit real secrets). To connect your own Firebase project, enable **Google Auth** and **Cloud Firestore**, configure `firebase-applet-config.json`, and deploy `firestore.rules`.

### 3. 本地开发 | Run Development Server
```bash
npm run dev
# 默认监听 / Default URL: http://localhost:3000
```

### 4. 类型校验、规则审计与生产构建 | Type-Check, Rules Lint & Build
```bash
# TypeScript 严格类型校验 / Strict TypeScript check
npm run lint

# Firestore 安全规则静态审计 / Lint Firestore security rules
npx eslint firestore.rules

# 生产环境打包 / Production bundle
npm run build
```

---

## 许可与免责声明 | License & Disclaimer

- **License**: Apache-2.0
- **训练安全提示 | Training Disclaimer**：本系统中的 1RM、弹跳与摸高计算模型基于公开运动科学研究并结合个人训练日志动态推演，仅供体能训练规划与参考；如在康复期间出现明显点状刺痛或急性拉伤症状，请立即停止高负荷跳跃与冲刺并咨询专业运动康复师。
