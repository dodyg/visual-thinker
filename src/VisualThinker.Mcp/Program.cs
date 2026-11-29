using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using VisualThinker.Mcp;

// An MCP server over stdio. An agent starts this program; it forwards every tool call to the running VisualThinker
// window over a per-user named pipe, because the board is owned by that window. Nothing here touches the network.
var builder = Host.CreateApplicationBuilder(args);

// stdout carries the protocol, so all logging goes to stderr.
builder.Logging.ClearProviders();
builder.Logging.AddConsole(options => options.LogToStandardErrorThreshold = LogLevel.Trace);

builder.Services.AddSingleton<IAgentGateway, PipeAgentGateway>();
builder.Services
    .AddMcpServer(options =>
    {
        options.ServerInfo = new() { Name = "visual-thinker", Version = "0.1.0" };
        options.ServerInstructions = DrawingTools.Instructions;
    })
    .WithStdioServerTransport()
    .WithTools<DrawingTools>();

await builder.Build().RunAsync();
