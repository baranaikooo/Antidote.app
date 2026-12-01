import { useEffect, useRef, useState } from "react";

import { BirthDateFields } from "@/components/BirthDateFields";
import { useHaptic } from "@/hooks/use-haptics";
import type { Gender, Orientation, UserProfile } from "@/lib/resonance";

export function ProfileForm({
  onSubmit,
  initialName = "",
}: {
  onSubmit: (p: UserProfile) => void;
  initialName?: string;
}) {
  const haptic = useHaptic();
  const [step, setStep] = useState<
    "SYSTEM_IDENTIFICATION" | "TEMPORAL_MATRIX" | "AGE_VERIFICATION" | "MARKET_ALIGNMENT"
  >(() => {
    if (typeof window === "undefined") return "SYSTEM_IDENTIFICATION";
    const saved = localStorage.getItem("reson:profile_step");
    if (
      saved === "TEMPORAL_MATRIX" ||
      saved === "AGE_VERIFICATION" ||
      saved === "MARKET_ALIGNMENT"
    ) {
      return saved;
    }
    return "SYSTEM_IDENTIFICATION";
  });

  const [name, setName] = useState(() => {
    if (typeof window === "undefined") return initialName;
    return localStorage.getItem("reson:profile_name") || initialName;
  });
  const [birthDate, setBirthDate] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem("reson:profile_birthDate") || "";
  });
  const [age, setAge] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = localStorage.getItem("reson:profile_age");
    return saved ? Number(saved) : null;
  });
  const [gender, setGender] = useState<Gender | "">(() => {
    if (typeof window === "undefined") return "";
    const saved = localStorage.getItem("reson:profile_gender");
    return saved === "male" || saved === "female" || saved === "other" ? saved : "";
  });
  const [targetMarket, setTargetMarket] = useState<"male" | "female" | "all" | "">(() => {
    if (typeof window === "undefined") return "";
    const saved = localStorage.getItem("reson:profile_targetMarket");
    return saved === "male" || saved === "female" || saved === "all" ? saved : "";
  });

  useEffect(() => {
    localStorage.setItem("reson:profile_step", step);
  }, [step]);
  useEffect(() => {
    localStorage.setItem("reson:profile_name", name);
  }, [name]);
  useEffect(() => {
    localStorage.setItem("reson:profile_birthDate", birthDate);
  }, [birthDate]);
  useEffect(() => {
    if (age !== null) {
      localStorage.setItem("reson:profile_age", String(age));
    } else {
      localStorage.removeItem("reson:profile_age");
    }
  }, [age]);
  useEffect(() => {
    localStorage.setItem("reson:profile_gender", gender);
  }, [gender]);
  useEffect(() => {
    localStorage.setItem("reson:profile_targetMarket", targetMarket);
  }, [targetMarket]);

  const [errorMessage, setErrorMessage] = useState("");
  const nameInputRef = useRef<HTMLInputElement>(null);
  const dateInputRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (step === "SYSTEM_IDENTIFICATION" && nameInputRef.current) {
      nameInputRef.current.focus();
    } else if (step === "TEMPORAL_MATRIX" && dateInputRef.current) {
      dateInputRef.current.focus();
    }
  }, [step]);

  function calculateAge(birthDateString: string): number {
    if (!birthDateString) return 0;
    const today = new Date();
    const [year, month, day] = birthDateString.split("-").map(Number);
    const birth = new Date(year, month - 1, day);
    let calculatedAge = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      calculatedAge--;
    }
    return calculatedAge;
  }

  function handleBirthDateChange(dateString: string) {
    setBirthDate(dateString);
    const calculatedAge = calculateAge(dateString);
    setAge(calculatedAge);
    if (errorMessage) setErrorMessage("");
  }

  function triggerError(msg: string) {
    haptic("warning");
    setErrorMessage(msg);
  }

  const nameTrim = name.trim();
  const isNameValid = nameTrim.length >= 2;
  const isDateValid = !!birthDate;
  const isAgeValid = age !== null && age >= 18 && age <= 99;
  const isAlignmentValid = !!gender && !!targetMarket;

  const stepNumber = {
    SYSTEM_IDENTIFICATION: 1,
    TEMPORAL_MATRIX: 2,
    AGE_VERIFICATION: 3,
    MARKET_ALIGNMENT: 4,
  }[step];

  return (
    <div className="personal-screen">
      <p className="personal-eyebrow mb-3" role="status">
        Krok {stepNumber} zo 4
      </p>

      {step === "SYSTEM_IDENTIFICATION" && (
        <form
          key="step-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (isNameValid) {
              haptic("tap");
              setStep("TEMPORAL_MATRIX");
              setErrorMessage("");
            } else {
              triggerError("Meno alebo prezývka musí mať aspoň 2 znaky.");
            }
          }}
          className="onboarding-panel"
        >
          <h1 className="personal-title">Predstav sa</h1>
          <p className="personal-intro mb-5">
            Napíš svoje meno alebo prezývku, pod ktorou ťa v aplikácii uvidia ostatní.
          </p>

          <div className="text-left space-y-2">
            <label htmlFor="profile-name" className="mb-2 block font-semibold">
              Meno
            </label>
            <input
              id="profile-name"
              ref={nameInputRef}
              value={name}
              onChange={(e) => {
                setName(e.target.value.slice(0, 30));
                if (errorMessage) setErrorMessage("");
              }}
              placeholder="Meno alebo prezývka"
              className="w-full rounded-2xl border-0 bg-muted px-4 py-3.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-accent"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              {errorMessage}
            </div>
          )}

          <button type="submit" className="priority-primary mt-6">
            Pokračovať
          </button>
        </form>
      )}

      {step === "TEMPORAL_MATRIX" && (
        <form
          key="step-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (isDateValid) {
              haptic("tap");
              setStep("AGE_VERIFICATION");
              setErrorMessage("");
            } else {
              triggerError("Zadaj dátum narodenia.");
            }
          }}
          className="onboarding-panel"
        >
          <h1 className="personal-title">Kedy máš narodeniny?</h1>
          <p className="personal-intro mb-5">
            Potrebujeme vedieť tvoj dátum narodenia, aby sme ti mohli zobraziť ľudí v správnom veku.
          </p>

          <BirthDateFields
            initialValue={birthDate}
            firstFieldRef={dateInputRef}
            onChange={handleBirthDateChange}
          />

          {errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex gap-2 mt-6">
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setStep("SYSTEM_IDENTIFICATION");
                setErrorMessage("");
              }}
              className="w-1/3 personal-action"
            >
              Späť
            </button>
            <button type="submit" className="priority-primary mt-0 w-2/3">
              Ďalej
            </button>
          </div>
        </form>
      )}

      {step === "AGE_VERIFICATION" && (
        <form
          key="step-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (isAgeValid) {
              haptic("success");
              setStep("MARKET_ALIGNMENT");
              setErrorMessage("");
            } else {
              triggerError("Skontroluj dátum narodenia. Zadaný vek musí byť od 18 do 99 rokov.");
            }
          }}
          className="onboarding-panel"
        >
          <h1 className="personal-title">Skontroluj si vek</h1>
          <p className="personal-intro mb-5">
            Podľa dátumu narodenia sme vypočítali tvoj vek. Sedí to?
          </p>

          <div className="text-left space-y-4">
            <div className="rounded-2xl bg-muted p-4">
              <p className="font-semibold">Tvoj vek: {age ?? "?"}</p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex gap-2 mt-6">
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setStep("TEMPORAL_MATRIX");
                setErrorMessage("");
              }}
              className="w-1/3 personal-action"
            >
              Späť
            </button>
            <button type="submit" className="priority-primary mt-0 w-2/3">
              Potvrdiť vek
            </button>
          </div>
        </form>
      )}

      {step === "MARKET_ALIGNMENT" && (
        <form
          key="step-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (isAlignmentValid) {
              haptic("success");
              setErrorMessage("");

              let calculatedOrientation: Orientation = "bi";
              if (targetMarket === "all" || gender === "other") {
                calculatedOrientation = "bi";
              } else if (gender === targetMarket) {
                calculatedOrientation = "homo";
              } else {
                calculatedOrientation = "hetero";
              }

              onSubmit({
                name: nameTrim,
                age: age || 18,
                birthDate,
                city: "Bratislava",
                gender: gender as Gender,
                orientation: calculatedOrientation,
                radiusKm: 250,
              });
            } else {
              triggerError("Vyber, ako sa chceš uvádzať a koho hľadáš.");
            }
          }}
          className="onboarding-panel"
        >
          <h1 className="personal-title">Koho chceš spoznať?</h1>
          <p className="personal-intro mb-5">
            Zvoľ svoje pohlavie a vyber si, koho v aplikácii hľadáš.
          </p>

          <div className="text-left space-y-4">
            <div>
              <p className="mb-2 font-semibold">Ja som</p>
              <div
                className="personal-segments rounded-full p-1 gap-1"
                role="group"
                aria-label="Ja som"
              >
                {(
                  [
                    { value: "male", label: "Muž" },
                    { value: "female", label: "Žena" },
                    { value: "other", label: "Nebinárna osoba" },
                  ] as const
                ).map((g) => (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => {
                      haptic("tap");
                      setGender(g.value);
                      if (errorMessage) setErrorMessage("");
                    }}
                    aria-pressed={gender === g.value}
                    className="personal-segment"
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 font-semibold">Hľadám</p>
              <div
                className="personal-segments rounded-full p-1 gap-1"
                role="group"
                aria-label="Hľadám"
              >
                {(
                  [
                    { value: "male", label: "Mužov" },
                    { value: "female", label: "Ženy" },
                    { value: "all", label: "Všetkých" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => {
                      haptic("tap");
                      setTargetMarket(t.value);
                      if (errorMessage) setErrorMessage("");
                    }}
                    aria-pressed={targetMarket === t.value}
                    className="personal-segment"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              {errorMessage}
            </div>
          )}

          <div className="flex gap-2 mt-6">
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setStep("AGE_VERIFICATION");
                setErrorMessage("");
              }}
              className="w-1/3 personal-action"
            >
              Späť
            </button>
            <button type="submit" className="priority-primary mt-0 w-2/3">
              Dokončiť profil
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
