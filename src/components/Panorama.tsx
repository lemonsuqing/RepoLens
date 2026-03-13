import React, { useEffect } from 'react';
import {
  ReactFlow,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  NodeProps,
  Edge,
  Node
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { SubFunctionAnalysisResult } from '../lib/ai';

// Custom Node Component
const FunctionNode = ({ data }: NodeProps) => {
  return (
    <div className="bg-white text-zinc-900 rounded-xl border-2 border-zinc-800 shadow-sm w-64 overflow-hidden font-sans">
      <Handle type="target" position={Position.Left} id="left" className="w-2 h-2 bg-zinc-800 !-ml-1" />
      <div className="bg-zinc-100 px-3 py-1.5 border-b-2 border-zinc-800 font-mono text-xs font-semibold truncate">
        {data.file as string}
      </div>
      <div className="p-3">
        <div className="font-bold text-sm mb-1 truncate">{data.name as string}</div>
        <div className="text-xs text-zinc-600 line-clamp-2">{data.description as string}</div>
        {data.drillDown !== undefined && (
          <div className="mt-2 flex items-center">
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
              data.drillDown === 1 ? 'bg-emerald-100 text-emerald-700' :
              data.drillDown === -1 ? 'bg-zinc-200 text-zinc-600' :
              'bg-amber-100 text-amber-700'
            }`}>
              {data.drillDown === 1 ? '需要下钻' : data.drillDown === -1 ? '无需下钻' : '不确定'}
            </span>
          </div>
        )}
      </div>
      <Handle type="source" position={Position.Bottom} id="bottom" className="w-2 h-2 bg-zinc-800 !-mb-1" />
    </div>
  );
};

const nodeTypes = {
  functionNode: FunctionNode,
};

interface PanoramaProps {
  data: SubFunctionAnalysisResult | null;
  entryFilePath: string;
}

export const Panorama: React.FC<PanoramaProps> = ({ data, entryFilePath }) => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  useEffect(() => {
    if (!data) {
      setNodes([]);
      setEdges([]);
      return;
    }

    const newNodes: Node[] = [];
    const newEdges: Edge[] = [];

    // Main Entry Node
    newNodes.push({
      id: 'entry',
      type: 'functionNode',
      position: { x: 50, y: 50 },
      data: {
        name: data.entryFunction.name,
        file: entryFilePath,
        description: data.entryFunction.description,
      },
    });

    // Sub Function Nodes
    const startX = 250;
    const startY = 200;
    const ySpacing = 150;

    data.subFunctions.forEach((subFn, index) => {
      const nodeId = `sub-${index}`;
      newNodes.push({
        id: nodeId,
        type: 'functionNode',
        position: { x: startX, y: startY + index * ySpacing },
        data: {
          name: subFn.name,
          file: subFn.file,
          description: subFn.description,
          drillDown: subFn.drillDown,
        },
      });

      newEdges.push({
        id: `e-entry-${nodeId}`,
        source: 'entry',
        target: nodeId,
        type: 'step', // Use step edge for right-angle turns
        sourceHandle: 'bottom',
        targetHandle: 'left',
        animated: true,
        style: { stroke: '#52525b', strokeWidth: 2, strokeDasharray: '5 5' },
      });
    });

    setNodes(newNodes);
    setEdges(newEdges);
  }, [data, entryFilePath, setNodes, setEdges]);

  if (!data) {
    return (
      <div className="h-full w-full flex items-center justify-center text-zinc-500 bg-zinc-950/50">
        <p className="text-sm">等待分析结果以生成全景图...</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-zinc-50">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.1}
        className="bg-zinc-100"
      >
        <Background color="#d4d4d8" gap={16} />
        <Controls className="bg-white border-zinc-200 fill-zinc-600" />
      </ReactFlow>
    </div>
  );
};
