import OpenAI from 'openai';

// Initialize the OpenAI client with custom base URL for LongCat
const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.longcat.chat/openai',
  dangerouslyAllowBrowser: true,
});

const MODEL = process.env.OPENAI_MODEL || 'LongCat-Flash-Chat';

export interface AIAnalysisResult {
  mainLanguages: string[];
  techStackTags: string[];
  potentialEntryFiles: string[];
  summary: string;
}

export interface AIAnalysisResponse {
  result: AIAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

export async function analyzeRepoFiles(filePaths: string[]): Promise<AIAnalysisResponse> {
  const prompt = `Analyze the following list of file paths from a GitHub repository.
Identify the main programming languages, the technology stack (frameworks, libraries, tools), and potential main entry files (e.g., index.js, main.go, App.tsx, etc.).
Provide a brief 1-2 sentence summary of what this project likely does based on the file names.
IMPORTANT: Please provide the summary and all other text in Simplified Chinese (简体中文).

Files:
${filePaths.join('\n')}

Respond with a JSON object in this exact format:
{
  "mainLanguages": ["language1", "language2"],
  "techStackTags": ["tag1", "tag2"],
  "potentialEntryFiles": ["path/to/entry1", "path/to/entry2"],
  "summary": "Brief summary in Simplified Chinese"
}
`;

  const requestConfig = {
    model: MODEL,
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await client.chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  return {
    result: JSON.parse(text) as AIAnalysisResult,
    rawRequest: requestConfig,
    rawResponse: text
  };
}

export interface EntryFileAnalysisResult {
  isEntryFile: boolean;
  reason: string;
}

export interface EntryFileAnalysisResponse {
  result: EntryFileAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

export async function analyzeEntryFile(
  githubUrl: string,
  summary: string,
  languages: string[],
  filePath: string,
  fileContent: string
): Promise<EntryFileAnalysisResponse> {
  const prompt = `Analyze the following file from a GitHub repository to determine if it is the main entry point of the project.

Project URL: ${githubUrl}
Project Summary: ${summary}
Main Languages: ${languages.join(', ')}

File Path: ${filePath}

File Content:
\`\`\`
${fileContent}
\`\`\`

Based on the file content and project context, is this file the main entry point of the application? Provide your reasoning.
IMPORTANT: Please provide the reasoning and all other text in Simplified Chinese (简体中文).

Respond with a JSON object in this exact format:
{
  "isEntryFile": true or false,
  "reason": "Your reasoning in Simplified Chinese"
}
`;

  const requestConfig = {
    model: MODEL,
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await client.chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  return {
    result: JSON.parse(text) as EntryFileAnalysisResult,
    rawRequest: requestConfig,
    rawResponse: text
  };
}

export interface SubFunctionAnalysisResult {
  entryFunction: {
    name: string;
    description: string;
  };
  subFunctions: {
    name: string;
    file: string;
    description: string;
    drillDown: number;
  }[];
}

export interface SubFunctionAnalysisResponse {
  result: SubFunctionAnalysisResult;
  rawRequest: any;
  rawResponse: string;
}

export async function analyzeSubFunctions(
  githubUrl: string,
  summary: string,
  filePath: string,
  fileContent: string,
  allFilePaths: string[]
): Promise<SubFunctionAnalysisResponse> {
  const prompt = `Analyze the following entry file from a GitHub repository to identify its main entry function and the key sub-functions it calls.

Project URL: ${githubUrl}
Project Summary: ${summary}

Entry File Path: ${filePath}

Entry File Content:
\`\`\`
${fileContent}
\`\`\`

All Project File Paths (for guessing where sub-functions are defined):
\`\`\`
${allFilePaths.slice(0, 500).join('\n')}
${allFilePaths.length > 500 ? '... (truncated)' : ''}
\`\`\`

Tasks:
1. Identify the main entry function in the provided file.
2. Identify up to 20 key sub-functions called by this entry function.
3. For each sub-function, determine if it's worth further drill-down analysis (-1 = no, 0 = unsure, 1 = yes).
4. Guess which file each sub-function might be defined in based on the provided list of all project file paths.
5. Provide a brief description of what each function likely does.

IMPORTANT: Please provide all descriptions and text in Simplified Chinese (简体中文).

Respond with a JSON object in this exact format:
{
  "entryFunction": {
    "name": "function name",
    "description": "description in Simplified Chinese"
  },
  "subFunctions": [
    {
      "name": "sub-function name",
      "file": "guessed file path",
      "description": "description in Simplified Chinese",
      "drillDown": 1
    }
  ]
}
`;

  const requestConfig = {
    model: MODEL,
    messages: [
      {
        role: 'system' as const,
        content: 'You are a code analysis assistant. Always respond with valid JSON. Provide all text in Simplified Chinese (简体中文).'
      },
      {
        role: 'user' as const,
        content: prompt
      }
    ],
    response_format: { type: 'json_object' as const }
  };

  const response = await client.chat.completions.create(requestConfig);

  const text = response.choices[0]?.message?.content;
  if (!text) throw new Error("No response from AI");
  return {
    result: JSON.parse(text) as SubFunctionAnalysisResult,
    rawRequest: requestConfig,
    rawResponse: text
  };
}