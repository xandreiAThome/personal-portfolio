"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { useLenis } from "lenis/react";
import { REVEAL_TRANSITION } from "@/lib/motion";
import type { Variants } from "motion/react";
import { ProjectCard } from "@/components/molecules/project-card";
import { SectionHeading } from "@/components/molecules/section-heading";
import { Markdown } from "@/components/atoms/markdown";
import { ProjectPanel } from "@/components/organisms/project-panel";
import type { Project, Section } from "@/lib/content";
import { plateNumber } from "@/lib/plate-number";
import { lightYears } from "@/lib/sky/readout";
import {
  PROJECT_CARD_SCROLL_MARGIN,
  projectId,
  projectSlug,
  useProjectHash,
} from "@/lib/project-hash";

interface ProjectsGridProps {
  section: Section<"projects">;
  projects: Project[];
}

export function ProjectsGrid({ section, projects }: ProjectsGridProps) {
  const { openSlug, open, close } = useProjectHash(projects.map((p) => p.slug));
  const openProject = projects.find((p) => p.slug === openSlug) ?? null;
  const lenis = useLenis();

  // If the page opens with a #project-<slug> hash, scroll to that Project once.
  // Read the hash from the browser, not from `openSlug`: during hydration
  // `openSlug` still holds the server value, which has no hash.
  const scrolledToHash = useRef(false);
  useEffect(() => {
    if (scrolledToHash.current || !lenis) return;
    scrolledToHash.current = true;
    const slug = projectSlug(
      window.location.hash,
      projects.map((p) => p.slug),
    );
    if (!slug) return;
    const card = document.getElementById(projectId(slug));
    if (card) lenis.scrollTo(card, { offset: -PROJECT_CARD_SCROLL_MARGIN, immediate: true });
  }, [lenis, projects]);

  // Hold the page still while the panel is open.
  useEffect(() => {
    if (!lenis || !openProject) return;
    lenis.stop();
    return () => lenis.start();
  }, [lenis, openProject]);

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.12,
      },
    },
  } satisfies Variants;

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: REVEAL_TRANSITION,
    },
  } satisfies Variants;

  return (
    <section id="projects" className="relative py-40 px-6">
      <div className="max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={REVEAL_TRANSITION}
          className="mb-24 text-center"
        >
          <SectionHeading eyebrow="Showcase" heading={section.heading} className="mb-8" />
          <Markdown
            html={section.body}
            className="text-muted-foreground text-xl md:text-2xl max-w-3xl mx-auto leading-relaxed"
          />
        </motion.div>

        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-100px" }}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10 md:gap-12"
        >
          {projects.map((project, index) => (
            <motion.div key={project.slug} variants={itemVariants}>
              <ProjectCard
                id={projectId(project.slug)}
                plate={plateNumber("Pl.", index)}
                title={project.title}
                summary={project.summary}
                image={project.image}
                tags={project.tags}
                isPrivate={project.private}
                star={`${project.star.name} · ${lightYears(project.star.distance)}`}
                onOpen={() => open(project.slug)}
              />
            </motion.div>
          ))}
        </motion.div>
      </div>
      <ProjectPanel project={openProject} onClose={close} />
    </section>
  );
}
