import { useState, useEffect, useRef, useCallback } from "react";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import "./App.css";

function App() {
  // Timer state
  const [totalMinutes, setTotalMinutes] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [isAlarmOn, setIsAlarmOn] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [isLandscape, setIsLandscape] = useState(true);

  const clockRef = useRef<SVGSVGElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const intervalRef = useRef<number>();

  // Load settings from localStorage
  useEffect(() => {
    const savedAlarmState = localStorage.getItem("alarmState");
    if (savedAlarmState !== null) {
      setIsAlarmOn(savedAlarmState === "true");
    }
    const savedLayoutMode = localStorage.getItem("layoutMode");
    if (savedLayoutMode !== null) {
      const landscape = savedLayoutMode === "landscape";
      setIsLandscape(landscape);
      // Apply saved layout on startup
      resizeWindow(landscape);
    }
  }, []);

  // Save alarm state to localStorage
  useEffect(() => {
    localStorage.setItem("alarmState", isAlarmOn.toString());
  }, [isAlarmOn]);

  // Save layout mode to localStorage
  useEffect(() => {
    localStorage.setItem("layoutMode", isLandscape ? "landscape" : "portrait");
  }, [isLandscape]);

  // Resize window based on mode
  const resizeWindow = async (landscape: boolean) => {
    try {
      const window = getCurrentWindow();
      if (landscape) {
        await window.setSize({ width: 520, height: 280 } as any);
      } else {
        await window.setSize({ width: 300, height: 420 } as any);
      }
    } catch (err) {
      console.log("Window resize error:", err);
    }
  };

  // Toggle layout mode
  const toggleLayoutMode = () => {
    const newMode = !isLandscape;
    setIsLandscape(newMode);
    resizeWindow(newMode);
  };

  // Handle window drag - only on drag handle
  const handleWindowDrag = async (e: React.MouseEvent) => {
    e.preventDefault();
    console.log("Drag handle clicked!");
    try {
      const win = getCurrentWindow();
      console.log("Window object:", win);
      await win.startDragging();
      console.log("startDragging called successfully");
    } catch (err) {
      console.error("Drag error:", err);
    }
  };

  // Sync state to Übersicht widget
  useEffect(() => {
    const minutes = Math.floor(remainingSeconds / 60);
    const seconds = remainingSeconds % 60;
    invoke("sync_widget_state", { minutes, seconds, running: isRunning }).catch(() => {});
  }, [remainingSeconds, isRunning]);

  // Timer countdown logic
  useEffect(() => {
    if (isRunning && remainingSeconds > 0) {
      intervalRef.current = window.setInterval(() => {
        setRemainingSeconds((prev) => {
          if (prev <= 1) {
            setIsRunning(false);
            setIsCompleted(true);
            handleTimerComplete();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isRunning, remainingSeconds]);

  const handleTimerComplete = async () => {
    // Play alarm sound if alarm is on
    if (isAlarmOn && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch((err) => console.log("Audio play error:", err));
    }

    // Send system notification
    try {
      let permissionGranted = await isPermissionGranted();
      if (!permissionGranted) {
        const permission = await requestPermission();
        permissionGranted = permission === "granted";
      }
      if (permissionGranted) {
        sendNotification({
          title: "Timer Complete!",
          body: "Your timer has finished. Time's up!",
        });
      }
    } catch (error) {
      console.log("Notification error:", error);
    }
  };

  const handleStart = () => {
    if (remainingSeconds > 0) {
      setIsRunning(true);
      setIsCompleted(false);
    }
  };

  const handlePause = () => {
    setIsRunning(false);
  };

  const handleReset = () => {
    setIsRunning(false);
    setRemainingSeconds(totalMinutes * 60);
    setIsCompleted(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const handleStop = () => {
    setIsRunning(false);
    setTotalMinutes(0);
    setRemainingSeconds(0);
    setIsCompleted(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const dismissCompletion = () => {
    setIsCompleted(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  // Calculate angle from mouse/touch position
  const getAngleFromEvent = useCallback((clientX: number, clientY: number) => {
    if (!clockRef.current) return 0;

    const rect = clockRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const deltaX = clientX - centerX;
    const deltaY = clientY - centerY;

    let angle = Math.atan2(deltaY, deltaX) * (180 / Math.PI);
    // Adjust so 0 degrees is at top (12 o'clock)
    angle = angle + 90;
    if (angle < 0) angle += 360;

    return angle;
  }, []);

  // Convert angle to minutes (0-60)
  const angleToMinutes = (angle: number): number => {
    const minutes = Math.round((angle / 360) * 60);
    return Math.min(60, Math.max(0, minutes));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isRunning) return;
    setIsDragging(true);
    updateTimeFromPosition(e.clientX, e.clientY);
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging || isRunning) return;
    updateTimeFromPosition(e.clientX, e.clientY);
  }, [isDragging, isRunning]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const updateTimeFromPosition = (clientX: number, clientY: number) => {
    const angle = getAngleFromEvent(clientX, clientY);
    const minutes = angleToMinutes(angle);
    setTotalMinutes(minutes);
    setRemainingSeconds(minutes * 60);
    setIsCompleted(false);
  };

  // Add global mouse event listeners when dragging
  useEffect(() => {
    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
      return () => {
        window.removeEventListener("mousemove", handleMouseMove);
        window.removeEventListener("mouseup", handleMouseUp);
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  // Calculate display values
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const timeDisplay = `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;

  // Calculate arc path for remaining time - use viewBox for scaling
  const svgSize = 400;
  const center = svgSize / 2;
  const radius = 170;
  const remainingMinutes = remainingSeconds / 60;
  const progress = (remainingMinutes / 60) * 100;
  const arcAngle = (progress / 100) * 360;

  return (
    <div className={`app ${isCompleted ? "completed" : ""} ${isLandscape ? "landscape" : "portrait"}`}>
      <div className="device-shell">
        <div className="drag-handle" onMouseDown={handleWindowDrag}>
          <div className="drag-indicator"></div>
        </div>
        <div className={`layout-container ${isLandscape ? "landscape" : "portrait"}`}>
          {/* Left side - Timer dial */}
          <div className="dial-section">
            <div className="timer-container" onClick={isCompleted ? dismissCompletion : undefined}>
        <svg
          ref={clockRef}
          className="clock-face"
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          onMouseDown={handleMouseDown}
        >
          <defs>
            {/* Brushed metal texture */}
            <filter id="brushed-metal">
              <feTurbulence type="fractalNoise" baseFrequency="0.9 0.02" numOctaves="2" result="noise" />
              <feColorMatrix type="saturate" values="0" />
              <feBlend in="SourceGraphic" in2="noise" mode="multiply" />
            </filter>

            {/* Metallic gradient for outer ring */}
            <linearGradient id="metal-ring" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#3a3a3a" />
              <stop offset="25%" stopColor="#4a4a4a" />
              <stop offset="50%" stopColor="#2a2a2a" />
              <stop offset="75%" stopColor="#404040" />
              <stop offset="100%" stopColor="#353535" />
            </linearGradient>

            {/* Inner dial gradient */}
            <radialGradient id="dial-face" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor="#252525" />
              <stop offset="70%" stopColor="#1a1a1a" />
              <stop offset="100%" stopColor="#0f0f0f" />
            </radialGradient>

            {/* Knob gradient for heavy mechanical feel */}
            <radialGradient id="knob-gradient" cx="35%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#606060" />
              <stop offset="50%" stopColor="#404040" />
              <stop offset="100%" stopColor="#252525" />
            </radialGradient>

            {/* Drop shadow for depth */}
            <filter id="heavy-shadow" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#000" floodOpacity="0.7" />
            </filter>
          </defs>

          {/* Outer bezel ring - heavy industrial look */}
          <circle
            cx={center}
            cy={center}
            r={radius + 15}
            fill="url(#metal-ring)"
            stroke="#1a1a1a"
            strokeWidth="2"
          />

          {/* Knurled grip texture on outer ring (120 grip marks) */}
          {[...Array(120)].map((_, i) => {
            const angle = (i * 3) - 90;
            const rad = (angle * Math.PI) / 180;
            const x1 = center + (radius + 5) * Math.cos(rad);
            const y1 = center + (radius + 5) * Math.sin(rad);
            const x2 = center + (radius + 14) * Math.cos(rad);
            const y2 = center + (radius + 14) * Math.sin(rad);
            return (
              <line
                key={`knurl-${i}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={i % 2 === 0 ? "#2a2a2a" : "#4a4a4a"}
                strokeWidth="1.5"
                opacity="0.8"
              />
            );
          })}

          {/* Main dial face */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="url(#dial-face)"
            stroke="#333"
            strokeWidth="3"
          />

          {/* Inner ring accent */}
          <circle
            cx={center}
            cy={center}
            r={radius - 5}
            fill="none"
            stroke="#2a2a2a"
            strokeWidth="1"
          />

          {/* Heavy detent notches (60 total) */}
          {[...Array(60)].map((_, i) => {
            const angle = (i * 6) - 90;
            const rad = (angle * Math.PI) / 180;
            const isFiveMin = i % 5 === 0;
            const innerRadius = isFiveMin ? radius - 28 : radius - 16;
            const x1 = center + innerRadius * Math.cos(rad);
            const y1 = center + innerRadius * Math.sin(rad);
            const x2 = center + (radius - 8) * Math.cos(rad);
            const y2 = center + (radius - 8) * Math.sin(rad);
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isFiveMin ? "#888888" : "#555555"}
                strokeWidth={isFiveMin ? "3" : "1"}
                strokeLinecap="round"
              />
            );
          })}

          {/* Numbers: 0, 15, 30, 45, 60 */}
          <text x={center} y="78" textAnchor="middle" className="clock-number">60</text>
          <text x={center + 118} y={center + 7} textAnchor="middle" className="clock-number">15</text>
          <text x={center} y={svgSize - 62} textAnchor="middle" className="clock-number">30</text>
          <text x={center - 118} y={center + 7} textAnchor="middle" className="clock-number">45</text>

          {/* Time arc - darker industrial red */}
          {remainingMinutes > 0 && (
            <path
              d={describeArc(center, center, radius - 20, 0, arcAngle)}
              fill="none"
              stroke="#8b3a3a"
              strokeWidth="10"
              strokeLinecap="butt"
              opacity="0.95"
              filter="url(#heavy-shadow)"
            />
          )}

          {/* Heavy mechanical grip knob */}
          {!isRunning && totalMinutes > 0 && (
            <g filter="url(#heavy-shadow)">
              {/* Outer knob ring */}
              <circle
                cx={center + (radius - 20) * Math.sin((totalMinutes / 60) * 2 * Math.PI)}
                cy={center - (radius - 20) * Math.cos((totalMinutes / 60) * 2 * Math.PI)}
                r="20"
                fill="url(#knob-gradient)"
                stroke="#555"
                strokeWidth="2"
                className="draggable-knob"
                style={{ cursor: isDragging ? "grabbing" : "grab" }}
              />
              {/* Knob grip line */}
              <line
                x1={center + (radius - 30) * Math.sin((totalMinutes / 60) * 2 * Math.PI)}
                y1={center - (radius - 30) * Math.cos((totalMinutes / 60) * 2 * Math.PI)}
                x2={center + (radius - 10) * Math.sin((totalMinutes / 60) * 2 * Math.PI)}
                y2={center - (radius - 10) * Math.cos((totalMinutes / 60) * 2 * Math.PI)}
                stroke="#707070"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </g>
          )}

          {/* Center hub - heavy machined look */}
          <circle
            cx={center}
            cy={center}
            r="35"
            fill="url(#knob-gradient)"
            stroke="#444"
            strokeWidth="2"
          />
          <circle
            cx={center}
            cy={center}
            r="25"
            fill="#1a1a1a"
            stroke="#333"
            strokeWidth="1"
          />
          <circle
            cx={center}
            cy={center}
            r="8"
            fill="#2a2a2a"
            stroke="#444"
            strokeWidth="1"
          />
        </svg>

            {/* Completion overlay */}
            {isCompleted && (
              <div className="completion-overlay">
                <div className="completion-text">TIME'S UP!</div>
                <div className="completion-dismiss">Click to dismiss</div>
              </div>
            )}
            </div>
          </div>

          {/* Right side - Controls */}
          <div className="controls-section">
            <div className="brand-header">
              <h1 className="title">G-TIMER</h1>
            </div>

            <div className="time-display">{timeDisplay}</div>

            <div className="controls">
              {!isRunning ? (
                <button
                  className="btn btn-start"
                  onClick={handleStart}
                  disabled={remainingSeconds === 0}
                  title="Start Timer"
                >
                  ▶
                </button>
              ) : (
                <button
                  className="btn btn-pause"
                  onClick={handlePause}
                  title="Pause Timer"
                >
                  ⏸
                </button>
              )}
              <button
                className="btn btn-reset"
                onDoubleClick={handleReset}
                disabled={totalMinutes === 0}
                title="Double-click to Reset"
              >
                ↻
              </button>
              <button
                className="btn btn-stop"
                onClick={handleStop}
                title="Stop and Clear"
              >
                ⏹
              </button>
            </div>

            <div className="toggle-row">
              <div className="alarm-toggle">
                <span className="alarm-label">alarm</span>
                <button
                  className={`alarm-switch ${isAlarmOn ? "on" : "off"}`}
                  onClick={() => setIsAlarmOn(!isAlarmOn)}
                  title={isAlarmOn ? "Alarm On" : "Alarm Off"}
                  aria-label="Alarm toggle"
                />
              </div>
              <div className="layout-toggle">
                <span className="layout-label">mode</span>
                <button
                  className={`layout-switch ${isLandscape ? "landscape" : "portrait"}`}
                  onClick={toggleLayoutMode}
                  title={isLandscape ? "Landscape Mode" : "Portrait Mode"}
                  aria-label="Layout toggle"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Audio element for alarm sound */}
        <audio ref={audioRef} loop>
          <source src="/alarm.mp3" type="audio/mpeg" />
          <source src="/alarm.ogg" type="audio/ogg" />
        </audio>
      </div>
    </div>
  );
}

// Helper function to describe SVG arc path
function describeArc(x: number, y: number, radius: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(x, y, radius, endAngle);
  const end = polarToCartesian(x, y, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";

  return [
    "M", start.x, start.y,
    "A", radius, radius, 0, largeArcFlag, 0, end.x, end.y
  ].join(" ");
}

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians)
  };
}

export default App;
