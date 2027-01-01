import type { SectionId, Sections, TargetId } from "./sections";

export interface Question {
  section: SectionId;
  text: string;
  /** Turns a short answer into a sentence that reads well inside the section. */
  lead?: string;
}

const BANK: Record<TargetId, Question[]> = {
  text: [
    { section: "context", text: "Who will read it, and what do they already know?", lead: "Reader:" },
    { section: "context", text: "What is it for? What should happen after someone reads it?", lead: "Purpose:" },
    { section: "output", text: "How long should it be, and in what shape?", lead: "Length and shape:" },
    { section: "output", text: "What should it sound like?", lead: "Tone:" },
    { section: "rules", text: "Is there anything it must include or must not say? Why?" },
  ],
  coding: [
    { section: "context", text: "Which language, framework and versions are you using?", lead: "Stack:" },
    { section: "context", text: "What happens now, and where is the code?", lead: "Now:" },
    { section: "rules", text: "What must not change?", lead: "Leave unchanged:" },
    { section: "output", text: "How will you know it works? Name a test or command.", lead: "Check:" },
  ],
  image: [
    { section: "context", text: "Where is it set, and what is the light like?" },
    { section: "role", text: "What should it look like: photo, ink, 3D, something else?" },
    { section: "output", text: "Where will it be used, and at what shape?" },
    { section: "rules", text: "Is there any text, or anything to leave out?" },
  ],
  video: [
    { section: "context", text: "Where is it set, and what is the light like?" },
    { section: "output", text: "How does the camera move, and how long is the shot?" },
    { section: "role", text: "What film look do you want?" },
    { section: "rules", text: "What must stay the same throughout the shot?" },
  ],
  agent: [
    { section: "context", text: "Which files, sites or tools can it use?", lead: "It may use:" },
    { section: "rules", text: "What must it ask you about first?", lead: "Ask me before:" },
    { section: "rules", text: "What is completely off limits?", lead: "Off limits:" },
    { section: "output", text: "What does finished look like, and how should it check?", lead: "Finished when:" },
    { section: "output", text: "What should it report back?", lead: "Report:" },
  ],
};

/** Questions that need no AI, chosen for the kind of prompt being written. */
export function standardQuestions(target: TargetId): Question[] {
  return BANK[target];
}

export function applyAnswers(sections: Sections, questions: Question[], answers: string[]): Sections {
  const next = { ...sections };
  questions.forEach((question, i) => {
    const answer = answers[i]?.trim();
    if (!answer) return;
    const line = question.lead ? `${question.lead} ${answer}` : answer;
    next[question.section] = [next[question.section].trim(), line].filter(Boolean).join("\n");
  });
  return next;
}
