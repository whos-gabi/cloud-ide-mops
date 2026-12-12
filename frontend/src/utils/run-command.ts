import type { Project } from '../types/project.ts'

// US12: the command the Run button types into a new terminal in the project's
// environment, for the file open in the editor.
export function buildRunCommand(language: Project['language'], path: string, runId: number) {
  const file = shellQuote(`/workspace/${path}`)
  switch (language) {
    case 'python':
      return `python3 ${file}`
    case 'javascript':
      return `node ${file}`
    case 'java':
      return `java ${file}`
    case 'cpp': {
      const compileAndRun = `g++ -std=c++17 ${file} -o "$tmp_dir/program" && "$tmp_dir/program"`
      return `tmp_dir=$(mktemp -d /tmp/cloud-ide-cpp-${runId}.XXXXXX) || exit 1; ${compileAndRun}; result=$?; rm -rf "$tmp_dir"; exit "$result"`
    }
  }
}

export function shellQuote(value: string) {
  return "'" + value.replace(/'/g, "'\\''") + "'"
}
