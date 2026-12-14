// US12 · Rulare program și afișarea ieșirii · US13 · Afișarea erorilor
//
// Runs the real command that the Run button types into the terminal, with
// bash, in a temporary folder standing for /workspace.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { buildRunCommand } from '../src/utils/run-command.ts'

const RED = '\u001b[31m'
const workspace = mkdtempSync(join(tmpdir(), 'cloud-ide-run-'))
after(() => rmSync(workspace, { recursive: true, force: true }))

type Language = Parameters<typeof buildRunCommand>[0]

function run(language: Language, name: string, source: string, timeLimitSeconds?: number) {
  writeFileSync(join(workspace, name), source)
  const command = buildRunCommand(language, name, 1, { root: workspace, timeLimitSeconds })
  // The terminal's shell is /bin/sh: the command must work there.
  const started = Date.now()
  const result = spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  return { output: result.stdout + result.stderr, stdout: result.stdout, stderr: result.stderr, seconds: (Date.now() - started) / 1000 }
}

// Lines of the output, with their colour codes.
const linesWith = (output: string, text: string) => output.split('\n').filter((line) => line.includes(text))

describe('Run command', () => {
  it('shows normal output as is and says the program ended', () => {
    const { stdout } = run('python', 'ok.py', 'print("hello")\n')
    assert.deepEqual(linesWith(stdout, 'hello'), ['hello'])
    assert.match(stdout, /Program exited with code 0/)
  })

  it('shows errors in red, with the file and line, and the exit code (US13)', () => {
    const { output } = run('python', 'bad.py', 'x = 1\nprint(undefined_name)\n')
    const traceback = linesWith(output, 'line 2')
    assert.equal(traceback.length, 1)
    assert.ok(traceback[0].includes('bad.py'))
    assert.ok(traceback[0].startsWith(RED), 'the error line is red')
    assert.ok(linesWith(output, 'NameError')[0].startsWith(RED))
    assert.match(output, /Program exited with code 1/)
  })

  it('keeps output and errors apart when a program writes both', () => {
    const { output } = run('javascript', 'both.js', 'console.log("out"); console.error("err")\n')
    assert.deepEqual(linesWith(output, 'out').filter((l) => !l.includes('exited')), ['out'])
    assert.ok(linesWith(output, 'err')[0].startsWith(RED))
  })

  it('stops a program over the time limit, with an explicit message (US12)', () => {
    const { output, seconds } = run('python', 'loop.py', 'while True:\n    pass\n', 1)
    assert.ok(seconds < 6, `stopped after ${seconds} s`)
    assert.match(output, /Time limit exceeded: the program was stopped after 1 s/)
  })

  it('says when C++ code does not compile, and does not run it', () => {
    const { output } = run('cpp', 'broken.cpp', 'int main() { return x; }\n')
    assert.ok(linesWith(output, 'error')[0].startsWith(RED))
    assert.match(output, /Compilation failed/)
    assert.doesNotMatch(output, /Program exited/)
  })

  it('compiles and runs C++, cleaning up the binary', () => {
    const { stdout } = run('cpp', 'hello.cpp', '#include <cstdio>\nint main() { std::puts("hi from c++"); }\n')
    assert.deepEqual(linesWith(stdout, 'hi from c++'), ['hi from c++'])
    assert.match(stdout, /Program exited with code 0/)
  })

  it('handles file names with spaces and quotes', () => {
    const { stdout } = run('python', "it's a test.py", 'print("quoted")\n')
    assert.deepEqual(linesWith(stdout, 'quoted'), ['quoted'])
  })

  it('runs a file by its extension, not the project language', () => {
    const { stdout } = run('python', 'main.js', 's = "helloo";\nconsole.log(s);\n')
    assert.deepEqual(linesWith(stdout, 'helloo'), ['helloo'])
    assert.match(stdout, /Program exited with code 0/)
  })

  it('says clearly when the runtime is not installed', () => {
    writeFileSync(join(workspace, 'x.js'), 'console.log(1)\n')
    // A PATH that has bash but no node.
    const bin = mkdtempSync(join(tmpdir(), 'cloud-ide-bin-'))
    symlinkSync(spawnSync('/bin/sh', ['-c', 'command -v bash'], { encoding: 'utf8' }).stdout.trim(), join(bin, 'bash'))
    const command = buildRunCommand('python', 'x.js', 1, { root: workspace })
    const result = spawnSync('/bin/sh', ['-c', command], { encoding: 'utf8', env: { PATH: bin } })
    rmSync(bin, { recursive: true, force: true })
    assert.match(result.stdout, /Cannot run JavaScript: "node" is not installed in this environment/)
    assert.equal(result.status, 127)
  })

  // Issue #40: every language runs as its own, whatever the project's language.
  const programs: [string, string, string][] = [
    ['hello.py', 'print("hi from python")\n', 'hi from python'],
    ['hello.js', 'console.log("hi from js")\n', 'hi from js'],
    ['hello.mjs', 'console.log("hi from mjs")\n', 'hi from mjs'],
    ['hello.ts', 'const who: string = "ts"\nconsole.log(`hi from ${who}`)\n', 'hi from ts'],
    ['Hello.java', 'class Hello { public static void main(String[] a) { System.out.println("hi from java"); } }\n', 'hi from java'],
    ['hello.c', '#include <stdio.h>\nint main(void) { puts("hi from c"); return 0; }\n', 'hi from c'],
    ['hello.cc', '#include <iostream>\nint main() { std::cout << "hi from cc" << std::endl; }\n', 'hi from cc'],
    ['hello.sh', 'echo "hi from bash"\n', 'hi from bash'],
  ]
  for (const projectLanguage of ['python', 'javascript', 'java', 'cpp'] as const) {
    for (const [name, source, expected] of programs) {
      it(`runs ${name} in a ${projectLanguage} project`, () => {
        const { stdout } = run(projectLanguage, name, source)
        assert.deepEqual(linesWith(stdout, expected), [expected])
        assert.match(stdout, /Program exited with code 0/)
      })
    }
  }

  it('runs a file without an extension as the project language', () => {
    const { stdout } = run('python', 'script', 'print("no extension")\n')
    assert.deepEqual(linesWith(stdout, 'no extension'), ['no extension'])
  })

  it('says a file that is not a program cannot be run', () => {
    const { stdout } = run('python', 'README.md', '# hi\n')
    assert.match(stdout, /README\.md is not a program that can be run/)
    assert.match(stdout, /Run supports: .*\.py .*\.js .*\.ts .*\.java .*\.c .*\.cpp .*\.sh/)
    assert.doesNotMatch(stdout, /Program exited/)
  })
})
