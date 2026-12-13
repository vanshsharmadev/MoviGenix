import React, { useState, useRef, useEffect, useId } from "react";

import "./AudioSelector.css";

/**
 * ISO 639-1 language name map for common languages
 */
const LANGUAGE_DISPLAY_NAMES = {
  en: "English",
  hi: "Hindi",
  ja: "Japanese",
  ko: "Korean",
  es: "Spanish",
  fr: "French",
  de: "German",
  ta: "Tamil",
  te: "Telugu",
  pt: "Portuguese",
  it: "Italian",
  ru: "Russian",
  zh: "Chinese",
  ar: "Arabic",
  th: "Thai",
  tr: "Turkish",
  pl: "Polish",
  nl: "Dutch",
  sv: "Swedish",
  da: "Danish",
  fi: "Finnish",
  no: "Norwegian",
  cs: "Czech",
  hu: "Hungarian",
  ro: "Romanian",
  el: "Greek",
  he: "Hebrew",
  id: "Indonesian",
  ms: "Malay",
  vi: "Vietnamese",
  uk: "Ukrainian",
  bg: "Bulgarian",
  hr: "Croatian",
  sk: "Slovak",
  sl: "Slovenian",
  bn: "Bengali",
  ml: "Malayalam",
  kn: "Kannada",
  mr: "Marathi",
  pa: "Punjabi",
  gu: "Gujarati",
};

const getLanguageName = (lang) => {
  if (!lang) return "Unknown";
  return (
    LANGUAGE_DISPLAY_NAMES[lang.iso_639_1] ||
    lang.english_name ||
    lang.name ||
    lang.iso_639_1 ||
    "Unknown"
  );
};

const AudioSelector = ({ availableLanguages = [], selectedAudio, originalLanguage, onAudioChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  const currentCode = selectedAudio || "original";
  const languages = availableLanguages.filter((lang, index, all) =>
    lang.iso_639_1 && lang.iso_639_1 !== "original" && all.findIndex(item => item.iso_639_1 === lang.iso_639_1) === index
  );
  const options = [{ code: "original", name: "Default audio", description: "Use the player's default track" },
    ...languages.map(lang => ({ code: lang.iso_639_1, name: getLanguageName(lang), description: lang.iso_639_1 === originalLanguage ? "Original language" : "" }))];
  const currentName = options.find(option => option.code === currentCode)?.name || currentCode.toUpperCase();

  useEffect(() => {
    if (!isOpen) return;
    const closeOutside = event => {
      if (!dropdownRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [isOpen]);

  if (!availableLanguages.length) return null;

  return (
    <div className="audio-picker" ref={dropdownRef}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false); }}
      onKeyDown={event => {
        if (event.key === "Escape" && isOpen) {
          event.stopPropagation(); setIsOpen(false); triggerRef.current?.focus();
        }
      }}>
      <button ref={triggerRef} type="button" className="audio-picker__trigger"
        aria-label={`Audio language: ${currentName}`} aria-expanded={isOpen} aria-controls={panelId}
        onClick={() => setIsOpen(open => !open)}>
        <i className="ri-headphone-line" aria-hidden="true" />
        <span>{currentName}</span>
        <i className={isOpen ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line"} aria-hidden="true" />
      </button>
      {isOpen && <div id={panelId} className="audio-picker__panel" role="group" aria-label="Audio language">
        <div className="audio-picker__heading"><span>Audio language</span><span>{languages.length} languages</span></div>
        <div className="audio-picker__list">
          {options.map(option => <button type="button" key={option.code} aria-pressed={currentCode === option.code}
            className="audio-picker__option" onClick={() => {
              if (currentCode !== option.code) onAudioChange(option.code);
              setIsOpen(false); triggerRef.current?.focus();
            }}>
            <span className="audio-picker__code" aria-hidden="true">{option.code === "original" ? <i className="ri-volume-up-line" /> : option.code.toUpperCase()}</span>
            <span className="audio-picker__label"><span>{option.name}</span>{option.description && <small>{option.description}</small>}</span>
            {currentCode === option.code && <i className="ri-check-line audio-picker__check" aria-hidden="true" />}
          </button>)}
        </div>
      </div>}
    </div>
  );
};

export default AudioSelector;
