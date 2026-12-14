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

interface Runner {
  label: string
  // The program that must exist in the environment.
  runtime: string
  steps: (runId: number) => string[]
}

// Compiled languages: build into a temporary folder, then run the binary.
const compiled = (compiler: string, standard: string) => (runId: number) => [
  `tmp_dir=$(mktemp -d /tmp/cloud-ide-build-${runId}.XXXXXX) || exit 1`,
  `trap 'rm -rf "$tmp_dir"' EXIT`,
  `printf '%sCompiling…%s\\n' "$dim" "$reset"`,
  `if ! run ${compiler} -std=${standard} "$file" -o "$tmp_dir/program"; then printf '\\n%s%s✖ Compilation failed.%s\\n' "$red" "$bold" "$reset"; exit 1; fi`,
  'timed "$tmp_dir/program"',
]

const RUNNERS = {
  python: { label: 'Python', runtime: 'python3', steps: () => ['timed python3 "$file"'] },
  javascript: { label: 'JavaScript', runtime: 'node', steps: () => ['timed node "$file"'] },
  typescript: { label: 'TypeScript', runtime: 'tsx', steps: () => ['timed tsx "$file"'] },
  // The source-file launcher compiles in memory; compile errors go to stderr.
  java: { label: 'Java', runtime: 'java', steps: () => ['timed java "$file"'] },
  c: { label: 'C', runtime: 'gcc', steps: compiled('gcc', 'c17') },
  cpp: { label: 'C++', runtime: 'g++', steps: compiled('g++', 'c++17') },
  bash: { label: 'Bash', runtime: 'bash', steps: () => ['timed bash "$file"'] },
} satisfies Record<string, Runner>

export type RunnerId = keyof typeof RUNNERS

// Every extension the editor highlights as a programming language (US07).
const EXTENSION_RUNNERS: Record<string, RunnerId> = {
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'typescript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  java: 'java',
  c: 'c',
  cc: 'cpp',
  cpp: 'cpp',
  cxx: 'cpp',
  'c++': 'cpp',
  sh: 'bash',
  bash: 'bash',
}

// The file's extension decides how it runs (main.js in a Python project runs
// with node). A file without an extension runs as the project's language;
// any other file (README.md, a header, JSON…) is not a program: null.
export function runnerForFile(path: string, projectLanguage: Language): RunnerId | null {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return projectLanguage
  return EXTENSION_RUNNERS[name.slice(dot + 1).toLowerCase()] ?? null
}

export const RUNNABLE_EXTENSIONS = Object.keys(EXTENSION_RUNNERS).map((extension) => `.${extension}`)

// US12: the command the Run button types into a new terminal in the project's
// environment, for the file open in the editor.
export function buildRunCommand(
  projectLanguage: Language,
  path: string,
  runId: number,
  { root = '/workspace', timeLimitSeconds = RUN_TIME_LIMIT_SECONDS }: RunCommandOptions = {},
) {
  const file = `${root}/${path}`
  const runner = runnerForFile(path, projectLanguage)
  const script = [
    ...PRELUDE,
    `limit=${Math.max(1, Math.floor(timeLimitSeconds))}`,
    `file=${shellQuote(file)}`,
    `printf '%s▶ Running %s (time limit: %s s)%s\\n\\n' "$dim" ${shellQuote(path)} "$limit" "$reset"`,
    ...(runner ? runnerSteps(RUNNERS[runner], runId) : notRunnable(path)),
  ].join('\n')
  return `bash -c ${shellQuote(script)} cloud-ide-run`
}

export function shellQuote(value: string) {
  return "'" + value.replace(/'/g, "'\\''") + "'"
}

// If the environment has no runtime for the file, say so instead of failing
// with a confusing error.
function runnerSteps(runner: Runner, runId: number): string[] {
  return [
    `if ! command -v ${runner.runtime} >/dev/null 2>&1; then printf '%s%s✖ Cannot run %s: "%s" is not installed in this environment.%s\\n' "$red" "$bold" ${shellQuote(runner.label)} ${shellQuote(runner.runtime)} "$reset"; exit 127; fi`,
    ...runner.steps(runId),
  ]
}

function notRunnable(path: string): string[] {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return [
    `printf '%s%s✖ %s is not a program that can be run.%s\\n' "$red" "$bold" ${shellQuote(name)} "$reset"`,
    `printf '%sRun supports: %s%s\\n' "$dim" ${shellQuote(RUNNABLE_EXTENSIONS.join(' '))} "$reset"`,
    'exit 1',
  ]
}
