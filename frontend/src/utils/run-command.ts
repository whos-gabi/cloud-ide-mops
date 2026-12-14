import type { Project } from '../types/project.ts'

// US12: a program running longer than this (wall-clock) is stopped. Includes
// the time spent waiting for input typed in the terminal.
export const RUN_TIME_LIMIT_SECONDS = 30

export interface RunCommandOptions {
  // Where the project's files are; tests use a temporary folder.
  root?: string
  timeLimitSeconds?: number
}

// The script runs in bash, while the terminal's own shell is /bin/sh: all of
// it goes to `bash -c`, so `exit` ends the run, not the terminal.
//
// US13: everything the program writes to stderr (compiler errors, tracebacks
// with file and line) is shown in red, apart from its normal output, and the
// run ends with a line that says how it ended.
const PRELUDE = [
  `red=$'\\e[31m'; bold=$'\\e[1m'; dim=$'\\e[2m'; yellow=$'\\e[33m'; green=$'\\e[32m'; reset=$'\\e[0m'`,
  // Each run has its own terminal tab: clear the echoed command.
  `printf '\\e[H\\e[2J\\e[3J'`,
  // stderr goes through a filter that colours it red. A line without its end
  // yet (an input() prompt) is shown after 0.1 s instead of waiting for it.
  `errors() { local line s; while true; do if IFS= read -r -t 0.1 line; then printf '%s%s%s\\n' "$red" "$line" "$reset";`,
  `  else s=$?; [ -n "$line" ] && printf '%s%s%s' "$red" "$line" "$reset"; [ $s -gt 128 ] || break; fi; done; }`,
  `run() { "$@" 2> >(errors >&2); local code=$?; wait $! 2>/dev/null; return $code; }`,
  // --foreground: the program can still read what is typed in the terminal.
  `timed() { run timeout --foreground --kill-after=2 "$limit" "$@"; local code=$?;`,
  `  if [ $code -eq 124 ] || [ $code -eq 137 ]; then printf '\\n%s%s⏱ Time limit exceeded: the program was stopped after %s s.%s\\n' "$yellow" "$bold" "$limit" "$reset";`,
  `  elif [ $code -eq 0 ]; then printf '\\n%s✔ Program exited with code 0%s\\n' "$green" "$reset";`,
  `  else printf '\\n%s%s✖ Program exited with code %s%s\\n' "$red" "$bold" "$code" "$reset"; fi; return $code; }`,
]

type Language = Project['language']

const EXTENSION_LANGUAGES: Record<string, Language> = {
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  java: 'java',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  'c++': 'cpp',
}

const RUNTIMES: Record<Language, string> = {
  python: 'python3',
  javascript: 'node',
  java: 'java',
  cpp: 'g++',
}

const LABELS: Record<Language, string> = {
  python: 'Python',
  javascript: 'JavaScript',
  java: 'Java',
  cpp: 'C++',
}

// The file's extension decides how it runs (main.js in a Python project runs
// with node). A file without a known extension runs as the project's language.
export function languageForFile(path: string, projectLanguage: Language): Language {
  const name = path.split('/').pop() ?? path
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return projectLanguage
  return EXTENSION_LANGUAGES[name.slice(dot + 1).toLowerCase()] ?? projectLanguage
}

// If the environment has no runtime for the file, say so instead of failing
// with a confusing error.
function runtimeCheck(language: Language): string {
  const runtime = RUNTIMES[language]
  return `if ! command -v ${runtime} >/dev/null 2>&1; then printf '%s%s✖ Cannot run %s: "%s" is not installed in this environment.%s\n' "$red" "$bold" ${shellQuote(LABELS[language])} ${shellQuote(runtime)} "$reset"; exit 127; fi`
}

function languageSteps(language: Language, runId: number): string[] {
  switch (language) {
    case 'python':
      return ['timed python3 "$file"']
    case 'javascript':
      return ['timed node "$file"']
    // The source-file launcher compiles in memory; compile errors go to stderr.
    case 'java':
      return ['timed java "$file"']
    case 'cpp':
      return [
        `tmp_dir=$(mktemp -d /tmp/cloud-ide-cpp-${runId}.XXXXXX) || exit 1`,
        `trap 'rm -rf "$tmp_dir"' EXIT`,
        `printf '%sCompiling…%s\\n' "$dim" "$reset"`,
        `if ! run g++ -std=c++17 "$file" -o "$tmp_dir/program"; then printf '\\n%s%s✖ Compilation failed.%s\\n' "$red" "$bold" "$reset"; exit 1; fi`,
        'timed "$tmp_dir/program"',
      ]
  }
}

// US12: the command the Run button types into a new terminal in the project's
// environment, for the file open in the editor.
export function buildRunCommand(
  projectLanguage: Language,
  path: string,
  runId: number,
  { root = '/workspace', timeLimitSeconds = RUN_TIME_LIMIT_SECONDS }: RunCommandOptions = {},
) {
  const file = `${root}/${path}`
  const language = languageForFile(path, projectLanguage)
  const script = [
    ...PRELUDE,
    `limit=${Math.max(1, Math.floor(timeLimitSeconds))}`,
    `file=${shellQuote(file)}`,
    `printf '%s▶ Running %s (time limit: %s s)%s\\n\\n' "$dim" ${shellQuote(path)} "$limit" "$reset"`,
    runtimeCheck(language),
    ...languageSteps(language, runId),
  ].join('\n')
  return `bash -c ${shellQuote(script)} cloud-ide-run`
}

export function shellQuote(value: string) {
  return "'" + value.replace(/'/g, "'\\''") + "'"
}
