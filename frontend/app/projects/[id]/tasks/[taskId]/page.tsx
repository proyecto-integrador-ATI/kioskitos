"use client";

import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { AppShell } from "../../../../../components/AppShell";
import { Loading, Notice } from "../../../../../components/Feedback";
import { Breadcrumb, type Crumb } from "../../../../../components/PageHeader";
import { TaskDetails } from "../../../../../components/TaskPanel";
import { getToken } from "../../../../../services/auth";
import { takeNotice } from "../../../../../services/notice";

const noSubscribe = () => () => {};

/** Full page of a task: the same content as the TaskPanel, with the name as the page title. */
function TaskDetail() {
  const router = useRouter();
  const { id, taskId } = useParams<{ id: string; taskId: string }>();
  // The token lives in localStorage, so it is only known in the browser.
  const signedIn = useSyncExternalStore(noSubscribe, () => getToken() !== null, () => false);
  const [notice, setNoticeMessage] = useState<string | null>(null);
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ label: "Proyecto", href: `/projects/${id}` }]);

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);

  return (
    <>
      <Breadcrumb
        items={[
          { label: "Proyectos", href: "/projects" },
          ...crumbs,
        ]}
      />
      {signedIn && (
        <div className="w-full max-w-[560px]">
          <TaskDetails
            key={taskId}
            projectId={id}
            taskId={taskId}
            titleAs="h1"
            notice={notice && <Notice>{notice}</Notice>}
            // Set by the edit page after saving; null on any other visit.
            onLoaded={(project, task) => {
              setNoticeMessage(takeNotice());
              const stage = project.stages.find((s) => s.id === task.stageId);
              setCrumbs([
                { label: project.name, href: `/projects/${project.id}` },
                ...(stage ? [{ label: stage.name, href: `/projects/${project.id}/stages/${stage.id}` }] : []),
                { label: task.name },
              ]);
            }}
          />
        </div>
      )}
    </>
  );
}

export default function TaskPage() {
  return (
    <AppShell active="Proyectos">
      {/* useParams needs a Suspense boundary because cacheComponents is enabled. */}
      <Suspense fallback={<Loading />}>
        <TaskDetail />
      </Suspense>
    </AppShell>
  );
}
