import { useEffect, useState } from 'react';
import {
  BookOpen,
  Languages,
  Loader2,
  Search,
  Sparkles,
  Square,
  Volume2,
  X
} from 'lucide-react';
import { api } from '../api';
import type { DictionaryResult } from '../types';

export const DICTIONARY_LANGUAGES = [
  'Tamil',
  'Hindi',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Chinese (Simplified)',
  'Japanese',
  'Korean',
  'Portuguese',
  'English'
];

const LANG_STORAGE_KEY = 'cs_dict_language';

export function getSavedDictionaryLanguage(): string {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && DICTIONARY_LANGUAGES.includes(saved)) return saved;
  } catch {
    // Ignore storage issues
  }
  return 'Tamil';
}

interface DictionaryDrawerProps {
  open: boolean;
  initialWord: string;
  initialContext: string;
  onClose: () => void;
}

export function DictionaryDrawer({
  open,
  initialWord,
  initialContext,
  onClose
}: DictionaryDrawerProps) {
  const [queryWord, setQueryWord] = useState(initialWord);
  const [contextText, setContextText] = useState(initialContext);
  const [targetLanguage, setTargetLanguage] = useState<string>(getSavedDictionaryLanguage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DictionaryResult | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const runLookup = async (wordToLookup: string, ctx: string, lang: string) => {
    const clean = wordToLookup.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.lookupDictionary({
        word: clean,
        context: ctx,
        targetLanguage: lang
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to look up word');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setSpeaking(false);
      return;
    }
    setQueryWord(initialWord);
    setContextText(initialContext);
    if (initialWord.trim()) {
      void runLookup(initialWord, initialContext, targetLanguage);
    } else {
      setResult(null);
      setError(null);
    }
  }, [open, initialWord, initialContext]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const handleListen = () => {
    if (!speechSupported) return;
    const wordToSpeak = result?.word || queryWord.trim();
    if (!wordToSpeak) return;

    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(wordToSpeak);
    utterance.lang = 'en-US';
    utterance.rate = 0.92;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleLanguageChange = (nextLang: string) => {
    setTargetLanguage(nextLang);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    } catch {
      // Ignore storage error
    }
    if (queryWord.trim()) {
      void runLookup(queryWord, contextText, nextLang);
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dict-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="study-drawer">
        <div className="study-drawer-header">
          <div className="modal-title-with-icon">
            <BookOpen size={18} />
            <h2 id="dict-drawer-title">AI Dictionary</h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close dictionary" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="study-drawer-body">
          <form
            className="dict-search-bar"
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(queryWord, contextText, targetLanguage);
            }}
          >
            <div className="dict-search-input-wrap">
              <Search size={15} className="search-icon" />
              <input
                type="text"
                className="input-field dict-search-input"
                value={queryWord}
                onChange={(e) => setQueryWord(e.target.value)}
                placeholder="Type or select a word..."
                aria-label="Word to look up"
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={loading || !queryWord.trim()}
            >
              {loading ? <Loader2 size={14} className="spin" /> : <span>Define</span>}
            </button>
          </form>

          <div className="dict-lang-row">
            <label htmlFor="dict-target-lang">Translate to native language:</label>
            <select
              id="dict-target-lang"
              className="input-field dict-lang-select"
              value={targetLanguage}
              onChange={(e) => handleLanguageChange(e.target.value)}
            >
              {DICTIONARY_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          {error ? (
            <div className="editor-error" role="alert">
              {error}
            </div>
          ) : null}

          {loading ? (
            <div className="dict-loading-box" role="status">
              <Loader2 size={18} className="spin" />
              <span>Looking up meaning &amp; context...</span>
            </div>
          ) : null}

          {!loading && result ? (
            <div className="dict-result-stack">
              <div className="dict-word-hero">
                <div className="dict-word-heading">
                  <h3>{result.word}</h3>
                  <div className="dict-meta-pills">
                    {result.partOfSpeech ? (
                      <span className="dict-pos-pill">{result.partOfSpeech}</span>
                    ) : null}
                    {result.phonetic ? (
                      <span className="dict-phonetic">{result.phonetic}</span>
                    ) : null}
                    {result.cached ? <span className="dict-cache-pill">Instant cache</span> : null}
                  </div>
                </div>

                <button
                  type="button"
                  id="btn-dict-listen"
                  className={`btn btn-sm ${speaking ? 'btn-primary' : 'btn-secondary'}`}
                  disabled={!speechSupported}
                  title={
                    speechSupported
                      ? 'Listen to pronunciation'
                      : 'Speech synthesis is not supported in this browser'
                  }
                  onClick={handleListen}
                >
                  {speaking ? <Square size={13} /> : <Volume2 size={15} />}
                  <span>{speaking ? 'Stop' : 'Listen'}</span>
                </button>
              </div>

              <div className="dict-section-card translation">
                <div className="dict-section-label">
                  <Languages size={14} aria-hidden="true" />
                  <span>Translation ({result.targetLanguage})</span>
                </div>
                <p className="dict-translation-text">{result.translation || '—'}</p>
              </div>

              <div className="dict-section-card">
                <div className="dict-section-label">
                  <BookOpen size={14} aria-hidden="true" />
                  <span>Definition</span>
                </div>
                <p className="dict-body-text">{result.definition || '—'}</p>
                {result.example ? (
                  <p className="dict-example-text">
                    <strong>Example:</strong> &ldquo;{result.example}&rdquo;
                  </p>
                ) : null}
              </div>

              <div className="dict-section-card context">
                <div className="dict-section-label">
                  <Sparkles size={14} aria-hidden="true" />
                  <span>In Content (Lesson Context)</span>
                </div>
                <p className="dict-body-text">{result.inContext || '—'}</p>
                {contextText ? (
                  <blockquote className="dict-context-quote">{contextText}</blockquote>
                ) : null}
              </div>
            </div>
          ) : null}

          {!loading && !result && !error ? (
            <div className="dict-empty-hint">
              Select any word inside the lesson or type a word above to view its pronunciation,{' '}
              <strong>{targetLanguage}</strong> translation, definition, and meaning in context.
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
