import { useEffect, useState } from "react";
import { AudioLines, CircleUserRound, Home, MessagesSquare } from "lucide-react";

function useIsKeyboardOrInputActive() {
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    function handleFocusIn(e: FocusEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        setIsActive(true);
      }
    }

    function handleFocusOut() {
      setTimeout(() => {
        const active = document.activeElement as HTMLElement | null;
        if (
          !active ||
          (active.tagName !== "INPUT" && active.tagName !== "TEXTAREA" && !active.isContentEditable)
        ) {
          setIsActive(false);
        }
      }, 100);
    }

    function handleViewportResize() {
      if (window.visualViewport) {
        const isShrunk = window.visualViewport.height < window.innerHeight * 0.75;
        if (isShrunk) {
          setIsActive(true);
        } else {
          const active = document.activeElement as HTMLElement | null;
          if (
            !active ||
            (active.tagName !== "INPUT" &&
              active.tagName !== "TEXTAREA" &&
              !active.isContentEditable)
          ) {
            setIsActive(false);
          }
        }
      }
    }

    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("focusout", handleFocusOut);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", handleViewportResize);
    }

    return () => {
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("focusout", handleFocusOut);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", handleViewportResize);
      }
    };
  }, []);

  return isActive;
}

export function BottomNav({
  active,
  unread,
  testDone,
  onHome,
  onMessages,
  onProfile,
}: {
  active: "home" | "messages" | "profile";
  unread: number;
  testDone: boolean;
  onHome: () => void;
  onMessages: () => void;
  onProfile: () => void;
}) {
  const isInputActive = useIsKeyboardOrInputActive();
  const items = [
    {
      id: "home",
      icon: testDone ? AudioLines : Home,
      label: testDone ? "Spojenia" : "Domov",
      onClick: onHome,
    },
    { id: "messages", icon: MessagesSquare, label: "Správy", onClick: onMessages, badge: unread },
    { id: "profile", icon: CircleUserRound, label: "Profil", onClick: onProfile },
  ];

  return (
    <nav
      aria-label="Hlavná navigácia"
      className="app-nav-dock"
      data-hidden={isInputActive}
      inert={isInputActive}
    >
      <div className="app-nav">
        {items.map(({ id, icon: Icon, label, onClick, badge }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            aria-current={id === active ? "page" : undefined}
            className="app-nav-item"
          >
            <span className="app-nav-icon">
              <Icon className="size-[1.375rem]" strokeWidth={2.25} aria-hidden="true" />
              {!!badge && <span className="app-nav-badge">{badge}</span>}
            </span>
            {label}
          </button>
        ))}
      </div>
    </nav>
  );
}
