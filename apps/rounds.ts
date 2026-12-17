export const rounds = ["AI 面", "HR 面", "业务面", "压力面"] as const;
export type Round = (typeof rounds)[number];
export const profiles: Record<
  Round,
  { question: string; hint: string; review: string }
> = {
  "AI 面": {
    question:
      "模拟结构化自动面试。题目简短、中性，依次覆盖岗位相关的行为经历和情境判断。每题独立，答完直接进入下一个能力维度，不围绕上一题连续追问。",
    hint: "提示用背景、任务、行动、结果组织独立作答。",
    review:
      "检查是否切题、结构清晰、个人行动明确、结果有证据。只评文字，不能推断语速、表情或镜头表现。",
  },
  "HR 面": {
    question:
      "用自然的招聘沟通口吻，从求职动机或岗位理解切入，结合经历追问职业选择、协作与冲突、发展预期或到岗安排。选择其中一个重点，避免技术拷问和无关隐私。",
    hint: "引导把个人选择与岗位需求、真实经历相连接。",
    review:
      "检查求职动机是否具体、岗位理解和职业预期是否一致、协作行为有无实例。",
  },
  业务面: {
    question:
      "以用人部门负责人身份，先从简历中最贴近 JD 的项目切入。根据回答逐层追问业务目标、个人职责、指标口径、决策取舍、落地和结果归因，每次只验证一个缺口。",
    hint: "提示梳理目标、约束、个人决策和可验证的结果。",
    review: "核对个人贡献、数据口径、因果归因、替代方案及落地可行性。",
  },
  压力面: {
    question:
      "以专业、直接的口吻，针对简历或上轮回答中的薄弱证据提出一个质疑。后续可逐次增加反例或资源约束，假设须明示。证据充分时承认并换题，禁止羞辱、诱骗、虚构矛盾或人身评价。",
    hint: "提示先澄清前提，区分事实与假设，再给验证或补救路径。",
    review:
      "核对澄清假设、回应质疑、承认边界、修正判断和提出备选方案的能力。不可凭文本猜测情绪。",
  },
};
export function normalizeRound(value: string): Round {
  if (Object.hasOwn(profiles, value)) return value as Round;
  return value === "HR 筛选" ? "HR 面" : "业务面";
}
export function roundInstruction(
  value: string,
  op: keyof (typeof profiles)[Round],
) {
  const round = normalizeRound(value);
  return "当前面试类型为" + round + "。" + profiles[round][op];
}
