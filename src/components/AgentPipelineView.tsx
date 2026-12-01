import React from 'react';
import { ArrowDown } from 'lucide-react';
import { AgentStepOutput, AssessmentApiResponse } from '../types/assessment';

interface AgentPipelineViewProps {
  steps: AgentStepOutput[];
  geminiResult: AssessmentApiResponse | null;
  sceneTitle: string;
}

export const AgentPipelineView: React.FC<AgentPipelineViewProps> = ({
  steps,
  geminiResult,
  sceneTitle,
}) => {
  const allSteps: AgentStepOutput[] = [
    ...steps,
    {
      agent_name: 'Agent 5: Response Planning (Gemini Grounded)',
      role: 'Synthesizes structured outputs from Agents 1–4 and known map facts into schema-validated JSON decision support.',
      inputs_summary:
        'Verified detection records + mapped facilities/roads + transparent priority breakdown + occlusion notes.',
      limits:
        'Strictly barred from inventing detections, coordinates, road closures, or autonomous commands. Requires trained responder verification.',
      payload: geminiResult
        ? geminiResult.assessment
        : {
            status: 'Not yet executed for this scene. Click "Run Gemini Synthesis" in Assessment view.',
          },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h1 className="text-lg font-display font-semibold text-slate-900">
          Multi-Agent Structured Handoff Pipeline
        </h1>
        <p className="text-sm text-slate-600 mt-1 max-w-3xl">
          Inspect the exact structured JSON handoffs and explicit operational limits across all five specialized agents for{' '}
          <strong className="text-slate-900">{sceneTitle}</strong>. Uncertain records and missing data are propagated downstream rather than silently dropped.
        </p>
      </div>

      <div className="space-y-3">
        {allSteps.map((step, index) => (
          <React.Fragment key={step.agent_name}>
            <div className="bg-white border border-slate-200 rounded-lg p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 space-y-2.5">
                <div className="text-xs font-mono text-sky-700 font-semibold">
                  Step 0{index + 1}
                </div>
                <h2 className="text-base font-display font-semibold text-slate-900">
                  {step.agent_name}
                </h2>
                <p className="text-xs text-slate-700 leading-relaxed">
                  <strong>Role:</strong> {step.role}
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  <strong>Inputs:</strong> {step.inputs_summary}
                </p>
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5 leading-relaxed">
                  <strong>Boundary & Uncertainty Rule:</strong> {step.limits}
                </p>
              </div>

              <div className="lg:col-span-7">
                <div className="text-xs font-medium text-slate-600 mb-1.5">
                  Structured Output Payload
                </div>
                <pre className="p-3.5 rounded-md bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto max-h-64">
                  {JSON.stringify(step.payload, null, 2)}
                </pre>
              </div>
            </div>

            {index < allSteps.length - 1 && (
              <div className="flex justify-center">
                <ArrowDown className="w-4 h-4 text-slate-400" />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
