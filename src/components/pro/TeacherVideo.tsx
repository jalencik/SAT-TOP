"use client";

import { useEffect, useState } from "react";
import { getTeacherVideo, type TeacherVideoAnswer } from "@/lib/teacher-video";
import { buildEmbedUrl } from "@/lib/course-embed";
import { LockIcon } from "@/components/app/icons";
import { useT } from "@/lib/i18n/client";

// A SAT TOP TEACHER ON THIS QUESTION (Pro): a short YouTube clip above the
// official explanation, for the hard questions the owner and Jahongir record.
// Nothing at all when there is no clip, so the panel looks as it always did.
export function TeacherVideo({ questionId }: { questionId: string }) {
  const t = useT();
  const [answer, setAnswer] = useState<TeacherVideoAnswer | null>(null);
  useEffect(() => {
    let left = false;
    getTeacherVideo(questionId)
      .catch((): TeacherVideoAnswer => ({ kind: "none" }))
      .then((found) => {
        if (!left) setAnswer(found);
      });
    return () => {
      left = true;
    };
  }, [questionId]);

  if (!answer || answer.kind === "none") return null;

  const who = answer.teacher ? t("{name} explains this question", { name: answer.teacher }) : t("A teacher explains this question");

  if (answer.kind === "locked") {
    return (
      <section className="flex items-start gap-3 rounded-card bg-lift px-4 py-3">
        <LockIcon className="mt-0.5 h-5 w-5 shrink-0 text-blue" />
        <p className="text-base text-text">
          {who}. <span className="text-text-2">{t("The video is for SAT TOP Pro students.")}</span>
        </p>
      </section>
    );
  }

  return (
    <section aria-label={who}>
      <h3 className="text-sm font-medium text-text-2">{who}</h3>
      <div className="mt-2 aspect-video w-full overflow-hidden rounded-control bg-surface">
        <iframe
          src={buildEmbedUrl(answer.youtubeId, 0)}
          title={who}
          className="h-full w-full"
          allow="accelerometer; encrypted-media; picture-in-picture"
          allowFullScreen
          loading="lazy"
        />
      </div>
    </section>
  );
}
