import type { Language } from '../models/project.model.js'

export interface StarterFile {
  path: string
  content: string
}

// The file every new project starts with (US04).
export const STARTER_FILES: Record<Language, StarterFile> = {
  python: {
    path: 'main.py',
    content: 'print("Hello, world!")\n',
  },
  javascript: {
    path: 'index.js',
    content: "console.log('Hello, world!')\n",
  },
  java: {
    path: 'Main.java',
    content: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, world!");
    }
}
`,
  },
  cpp: {
    path: 'main.cpp',
    content: `#include <iostream>

int main() {
    std::cout << "Hello, world!" << std::endl;
    return 0;
}
`,
  },
}
