import React, { useEffect, useMemo, useCallback } from 'react';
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
  Node,
  NodeMouseHandler,
  MarkerType
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from 'dagre';
import { RecursiveAnalysisNode, FunctionModule, MODULE_COLORS, RouteInfo, HttpMethod } from '../lib/ai';
import { Globe, Zap } from 'lucide-react';

// 布局配置 - 按层级分列，列内节点垂直排列
const LAYOUT_CONFIG = {
  nodeWidth: 180,
  nodeHeight: 70,
  // 同一列内节点之间的垂直间距
  nodesep: 30,
  // 列与列之间的水平间距
  ranksep: 120,
  // 画布边距
  marginx: 60,
  marginy: 40,
};

// 使用 dagre 计算分层列布局（LR = 从左到右，每列垂直排列）
function calculateLayout(
  nodes: Node[],
  edges: Edge[]
): { nodes: Node[]; edges: Edge[] } {
  if (nodes.length === 0) return { nodes, edges };

  const g = new dagre.graphlib.Graph();
  
  g.setGraph({
    rankdir: 'LR',  // 从左到右：每列是一层，列内节点垂直排列
    nodesep: LAYOUT_CONFIG.nodesep,
    ranksep: LAYOUT_CONFIG.ranksep,
    marginx: LAYOUT_CONFIG.marginx,
    marginy: LAYOUT_CONFIG.marginy,
  });
  
  g.setDefaultEdgeLabel(() => ({}));

  // 添加节点
  nodes.forEach((node) => {
    g.setNode(node.id, {
      width: LAYOUT_CONFIG.nodeWidth,
      height: LAYOUT_CONFIG.nodeHeight,
    });
  });

  // 添加边
  edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  // 计算布局
  dagre.layout(g);

  // 获取计算后的位置
  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = g.node(node.id);
    return {
      ...node,
      position: {
        x: nodeWithPosition.x - LAYOUT_CONFIG.nodeWidth / 2,
        y: nodeWithPosition.y - LAYOUT_CONFIG.nodeHeight / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

// Custom Node Component
const FunctionNode = ({ data }: NodeProps) => {
  const status = (data.status as string) || 'completed';
  const statusReason = data.statusReason as string | undefined;
  const moduleColor = data.moduleColor as string | undefined;
  const isHighlighted = data.isHighlighted as boolean;
  const isDimmed = data.isDimmed as boolean;
  const route = data.route as RouteInfo | undefined;
  const isBridgedEntry = data.isBridgedEntry as boolean | undefined;
  const bridgeType = data.bridgeType as string | undefined;
  
  // 获取模块颜色
  const colorInfo = MODULE_COLORS.find(c => c.name === moduleColor) || MODULE_COLORS[0];
  
  // 样式
  const opacity = isDimmed ? 'opacity-30' : 'opacity-100';
  
  // 状态边框颜色
  const getBorderColor = () => {
    if (status === 'error') return '#ef4444';
    if (status === 'skipped') return '#f59e0b';
    if (status === 'analyzing') return '#3b82f6';
    if (moduleColor) return colorInfo.solid;
    return '#10b981';
  };

  // HTTP 方法颜色
  const httpMethodColors: Record<HttpMethod, string> = {
    'GET': '#10b981',
    'POST': '#3b82f6',
    'PUT': '#f59e0b',
    'DELETE': '#ef4444',
    'PATCH': '#8b5cf6',
    'HEAD': '#6b7280',
    'OPTIONS': '#6b7280',
    'ALL': '#10b981',
  };

  return (
    <div 
      className={`bg-white rounded-lg shadow-md overflow-hidden ${opacity} transition-all duration-200 cursor-pointer hover:shadow-lg hover:scale-[1.02]`}
      style={{ 
        width: LAYOUT_CONFIG.nodeWidth,
        borderLeft: `4px solid ${getBorderColor()}`,
      }}
      title="点击查看源代码"
    >
      {/* 左侧 Handle - 接收来自上级的连接 */}
      <Handle type="target" position={Position.Left} id="left" className="!w-2 !h-2 !bg-zinc-400 !border-none" />
      
      {/* 内容区 */}
      <div className="p-2">
        {/* 文件路径 */}
        <div className="text-[9px] text-zinc-400 truncate mb-0.5 font-mono">
          {data.file as string}
        </div>
        
        {/* 路由信息 */}
        {route && (
          <div className="flex items-center gap-1 mb-0.5">
            <span 
              className="px-1 py-0.5 rounded text-[8px] font-bold text-white"
              style={{ backgroundColor: httpMethodColors[route.httpMethod] || '#6b7280' }}
            >
              {route.httpMethod}
            </span>
            <code className="text-[9px] text-blue-600 truncate flex-1">
              {route.path}
            </code>
          </div>
        )}
        
        {/* 函数名 */}
        <div className="font-semibold text-xs text-zinc-800 truncate flex items-center gap-1">
          {isBridgedEntry && <Zap size={10} className="text-purple-500 shrink-0" />}
          {data.name as string}
        </div>
        
        {/* 描述 */}
        <div className="text-[10px] text-zinc-500 line-clamp-2 mt-0.5">
          {data.description as string}
        </div>
        
        {/* 状态标签 */}
        <div className="flex items-center gap-1 mt-1 flex-wrap">
          {status !== 'completed' && (
            <span 
              className="text-[8px] px-1 py-0.5 rounded-full"
              style={{ 
                backgroundColor: status === 'error' ? '#fef2f2' : status === 'skipped' ? '#fffbeb' : '#eff6ff',
                color: getBorderColor()
              }}
            >
              {status === 'skipped' ? '已跳过' : status === 'error' ? '错误' : '分析中'}
            </span>
          )}
          
          {data.childCount !== undefined && (data.childCount as number) > 0 && (
            <span className="text-[8px] px-1 py-0.5 rounded-full bg-blue-50 text-blue-600">
              →{(data.childCount as number)}
            </span>
          )}
          
          {data.moduleName && (
            <span 
              className="text-[8px] px-1 py-0.5 rounded-full"
              style={{ 
                backgroundColor: `${colorInfo.solid}15`,
                color: colorInfo.solid 
              }}
            >
              {data.moduleName as string}
            </span>
          )}
        </div>
        
        {/* 错误原因 */}
        {statusReason && (
          <div className="text-[8px] text-red-500 mt-0.5 truncate italic">
            {statusReason}
          </div>
        )}
      </div>
      
      {/* 右侧 Handle - 连接到下级 */}
      <Handle type="source" position={Position.Right} id="right" className="!w-2 !h-2 !bg-zinc-400 !border-none" />
    </div>
  );
};

const nodeTypes = {
  functionNode: FunctionNode,
};

interface PanoramaProps {
  data: RecursiveAnalysisNode | null;
  entryFilePath?: string;
  modules?: FunctionModule[];
  functionModuleMap?: Record<string, string>;
  selectedModuleId?: string | null;
  onNodeClick?: (filePath: string, functionName: string, startLine?: number) => void;
}

export const Panorama: React.FC<PanoramaProps> = ({ 
  data, 
  modules = [], 
  functionModuleMap = {},
  selectedModuleId = null,
  onNodeClick
}) => {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  // 处理节点点击
  const handleNodeClick: NodeMouseHandler = useCallback((event, node) => {
    if (onNodeClick && node.data.filePath) {
      onNodeClick(
        node.data.filePath as string,
        node.data.name as string,
        node.data.startLine as number | undefined
      );
    }
  }, [onNodeClick]);

  // 构建节点和边，然后计算布局
  const { nodes: layoutedNodes, edges: layoutedEdges } = useMemo(() => {
    if (!data) {
      return { nodes: [], edges: [] };
    }

    const rawNodes: Node[] = [];
    const rawEdges: Edge[] = [];
    
    // 遍历树结构
    function traverse(node: RecursiveAnalysisNode, parentId: string | null) {
      const nodeId = node.id;
      
      // 获取模块信息
      const moduleId = functionModuleMap[nodeId];
      const module = modules.find(m => m.id === moduleId);
      const colorInfo = module ? MODULE_COLORS.find(c => c.name === module.color) || MODULE_COLORS[0] : null;
      
      // 判断高亮状态
      const isHighlighted = selectedModuleId === null || moduleId === selectedModuleId;
      const isDimmed = selectedModuleId !== null && moduleId !== selectedModuleId;
      
      // 创建节点
      rawNodes.push({
        id: nodeId,
        type: 'functionNode',
        position: { x: 0, y: 0 },
        data: {
          name: node.functionName,
          file: node.filePath,
          filePath: node.filePath,
          description: node.description,
          depth: node.depth,
          status: node.status,
          statusReason: node.statusReason,
          childCount: node.children.length,
          moduleColor: colorInfo?.name,
          moduleName: module?.name,
          isHighlighted,
          isDimmed,
          startLine: node.startLine,
          route: node.route,
          isBridgedEntry: node.isBridgedEntry,
          bridgeType: node.bridgeType,
        },
      });
      
      // 创建边
      if (parentId) {
        const childModuleId = functionModuleMap[nodeId];
        const childModule = modules.find(m => m.id === childModuleId);
        const childColorInfo = childModule ? MODULE_COLORS.find(c => c.name === childModule.color) || MODULE_COLORS[0] : null;
        
        const edgeColor = isDimmed ? '#d4d4d8' : 
                          node.status === 'skipped' ? '#a1a1aa' : 
                          node.status === 'error' ? '#ef4444' : 
                          childColorInfo ? childColorInfo.solid : '#3b82f6';
        
        rawEdges.push({
          id: `e-${parentId}-${nodeId}`,
          source: parentId,
          target: nodeId,
          sourceHandle: 'right',
          targetHandle: 'left',
          type: 'smoothstep',
          animated: node.status === 'analyzing',
          style: { 
            stroke: edgeColor,
            strokeWidth: isDimmed ? 1.5 : 2,
            opacity: isDimmed ? 0.3 : 1,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: edgeColor,
            width: 10,
            height: 10,
          },
        });
      }
      
      // 递归处理子节点
      for (const child of node.children) {
        traverse(child, nodeId);
      }
    }
    
    traverse(data, null);
    
    // 使用 dagre 计算分层列布局
    return calculateLayout(rawNodes, rawEdges);
  }, [data, modules, functionModuleMap, selectedModuleId]);

  // 更新节点和边
  useEffect(() => {
    if (layoutedNodes.length > 0) {
      setNodes(layoutedNodes);
      setEdges(layoutedEdges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [layoutedNodes, layoutedEdges, setNodes, setEdges]);

  if (!data) {
    return (
      <div className="h-full w-full flex items-center justify-center text-zinc-500 bg-zinc-950/50">
        <p className="text-sm">等待分析结果以生成全景图...</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-gradient-to-r from-zinc-50 to-zinc-100">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.1 }}
        minZoom={0.1}
        maxZoom={2}
        panOnScroll
        selectionOnDrag
        panOnDrag={[1, 2]}
        selectNodesOnDrag={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#e4e4e7" gap={20} size={1} />
        <Controls 
          className="bg-white border border-zinc-200 rounded-lg shadow-sm" 
          showInteractive={false}
        />
      </ReactFlow>
    </div>
  );
};