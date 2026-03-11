import { inngest } from "./client";
import { openai, createAgent, createTool, createNetwork } from "@inngest/agent-kit";
import { Sandbox } from "@e2b/code-interpreter";
import { z } from "zod";
import { getSandbox, lastAssistantTextMessageContent } from "./utils";

const model = openai({
  model: "MiniMaxAI/MiniMax-M2.5",
  apiKey: process.env.DEEP_INFRA_API_KEY,
  baseUrl: "https://api.deepinfra.com/v1/openai",
});


export const helloWorld = inngest.createFunction(
  { id: "hello-world" },
  { event: "test/hello.world" },
  async ({ event, step }) => {
    const sandboxId = await step.run("get-sandbox-id", async () => {
      const sandbox = await Sandbox.create("vijaypreetham1/codegen-test-0");
      return sandbox.sandboxId;
    });

    const codeAgent = createAgent({
      name: "Agent",
      system: "You are a coding agent. You need to create next js app",
      model,
      tools: [
        createTool({
          name: "terminal", 
          description: "Use the terminal to run your commands for search, read, write, update and anything you see fit", 
          parameters: z.object({
            command: z.string(),
          }), 
          handler: async ({command}, {step}) => {
              return await step?.run("terminal", async () => {
                const buffers = {stdout: "", stderr: ""};
                try {
                  const sandbox = await getSandbox(sandboxId);
                  const result = await sandbox.commands.run(command, {
                    onStdout: (data: string) => {
                      buffers.stdout += data;
                    }, 
                    onStderr: (data: string) => {
                      buffers.stderr += data;
                    }
                  }); 

                  return result.stdout;
                } catch (error) {
                  buffers.stderr += error instanceof Error ? error.message : String(error);
                  return `Error: ${buffers.stderr}`;
                }
              })
          }
        }), 
      ], 
      lifecycle: {
        onResponse: async ({result, network}) => {
            const lastAssistantMessageText = lastAssistantTextMessageContent(result);
            if (lastAssistantMessageText && network){
              if(lastAssistantMessageText.includes('<turn_end>')){
                network.state.data.summary = lastAssistantMessageText;
              }
            }

            return result;
        }
      }
    });

    const network = createNetwork({
      name: "codgen-test-0-network", 
      agents: [codeAgent], 
      maxIter: 20, 
      router: async ({network}) => {
        const summary = network.state.data.summary;

        if(summary) return;

        return codeAgent;
      }
    })

    const result = await network.run(event.data.prompt);

    const sandboxUrl = await step.run("get-sandbox-url", async () => {
      const sandbox = await getSandbox(sandboxId);
      const host = sandbox.getHost(3000);
      return `https://${host}`;
    });

    return { result, sandboxUrl };
  },
);
