"use client";
import { useEffect, useRef } from "react";
import type { Profile } from "../modules/osd/profiles";
import { VideoCanvas } from "../modules/osd/software";
import { drawCover } from "@/platform/osd";

// Keep the editor usable offline or when there is no catalog cover.
function course(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, 360);
  sky.addColorStop(0, "#467caa");
  sky.addColorStop(0.52, "#f8e5c8");
  sky.addColorStop(0.53, "#7f9665");
  sky.addColorStop(1, "#334a38");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 640, 360);
  ctx.strokeStyle = "#475457";
  for (let i = 0; i < 60; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 11, 190);
    ctx.lineTo(i * 11, 166 + 14 * Math.sin(i) + 10 * Math.sin(i / 4));
    ctx.stroke();
  }
  ctx.fillStyle = "#b9b8ac";
  ctx.beginPath();
  ctx.moveTo(40, 360);
  ctx.lineTo(365, 190);
  ctx.lineTo(375, 190);
  ctx.lineTo(450, 360);
  ctx.fill();
  for (const [x, y, w] of [
    [370, 200, 40],
    [300, 260, 125],
    [172, 330, 220],
  ]) {
    ctx.lineWidth = w / 12;
    ctx.strokeStyle = "#ea7742";
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x - w / 2, y - w);
    ctx.lineTo(x + w / 2, y - w);
    ctx.lineTo(x + w / 2, y);
    ctx.stroke();
  }
}

export function OsdPreview({ profile, signal }: { profile: Profile; signal: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ profile, signal });
  useEffect(() => {
    latest.current = { profile, signal };
  }, [profile, signal]);
  useEffect(() => {
    const abort = new AbortController();
    const video = new VideoCanvas(canvas.current!);
    video.resize(960, 540);
    const ctx = video.source;
    ctx.save();
    ctx.scale(1.5, 1.5);
    course(ctx);
    ctx.restore();
    void drawCover(ctx, abort.signal).catch(() => {});
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const render = () => {
      const { profile, signal } = latest.current;
      video.draw(profile, signal, performance.now(), reduced.matches);
    };
    render();
    const timer = setInterval(render, 80);
    return () => {
      clearInterval(timer);
      abort.abort();
    };
  }, []);
  return <canvas aria-hidden ref={canvas} />;
}
