"use client";
import Image from "next/image";
import { motion } from "motion/react";
import { REVEAL_TRANSITION } from "@/lib/motion";
import { Frame } from "@/components/atoms/frame";
import { Markdown } from "@/components/atoms/markdown";
import { SkillIcon } from "@/components/atoms/skill-icon";
import { SectionHeading } from "@/components/molecules/section-heading";
import type { Section } from "@/lib/content";

interface AboutSectionProps {
  about: Section<"about">;
}

export function AboutSection({ about }: AboutSectionProps) {
  return (
    <section
      id="about"
      className="relative py-32 px-6 min-h-screen flex items-center"
    >
      <div className="max-w-4xl mx-auto flex flex-col items-center text-center">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={REVEAL_TRANSITION}
          className="flex flex-col items-center gap-10 mb-12"
        >
          <Frame className="p-2">
            <Image
              src={about.photo}
              alt="Profile photo"
              width={160}
              height={160}
              className="size-32 md:size-40 object-cover"
            />
          </Frame>
          <SectionHeading eyebrow="Biography" heading={about.heading} />
        </motion.div>

        <div className="space-y-10 max-w-3xl">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.15 }}
          >
            <Markdown
              html={about.intro}
              className="text-xl md:text-2xl text-foreground leading-relaxed"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.3 }}
          >
            <Markdown
              html={about.description}
              className="space-y-10 text-lg text-muted-foreground leading-relaxed"
            />
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.45 }}
            className="flex flex-col items-center pt-10"
          >
            <h3 className="data-label text-muted-foreground mb-8">Technical Stack</h3>
            <ul className="flex flex-wrap justify-center gap-3">
              {about.skills.map((skill) => (
                <li
                  key={skill}
                  className="data-label inline-flex items-center gap-2 border border-hairline px-3 py-1.5 text-foreground"
                >
                  <SkillIcon name={skill} className="size-3.5 text-accent/85" />
                  <span>{skill}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
