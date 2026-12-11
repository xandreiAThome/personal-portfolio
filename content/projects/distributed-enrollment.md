---
title: "Distributed Enrollment"
summary: "An online enrollment system split into independent services that talk over gRPC, with databases that fail over by themselves."
image: "/showcase/distributed-enrollment.png"
tags: ["TypeScript", "Next.js", "NestJS", "gRPC", "PostgreSQL", "Docker"]
private: true
order: 8
---

An online enrollment system for students and faculty. They sign in at one web address and use the course catalog, course offerings, enrollment and grades.

The system is split into eight parts that each run on their own and can live on different machines. A proxy serves the one address. A Next.js app shows the pages, and a NestJS gateway takes the browser's requests and calls five services over gRPC: identity, catalog, enrollment, grades and notifications.

Each service has its **own PostgreSQL database**. Four of them run as a primary and secondary pair, and the pair fails over by itself in about seven seconds. A failure demo stops each primary, takes each database down, and crashes the proxy and the gateway, then checks that the app recovers.

The notifications service sends password reset and enrollment confirmation emails. Everything runs in Docker Compose, and each container has a fixed IP address.
