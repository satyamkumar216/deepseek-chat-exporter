# DeepSeek Chat Exporter

A Google Chrome extension to export chat logs from chat.deepseek.com to PDF format and visualize conversation paths in a mind map.

## Features

### PDF Export
- Exports the active chat thread to a formatted PDF.
- Preserves mathematical equations (via KaTeX formatting) and syntax-highlighted code blocks.
- Uses clear, readable typographic styling with distinct Question and Answer bubbles.
- Places thought process steps in a dedicated block.

### Mind Map Visualization
- Displays conversation flows in a slide-out panel.
- Groups questions and answers into branching trees by detecting copied phrases and contextual line similarities.
- Generates clean connecting lines and sequential turn numbering for easy navigation.
- Clickable nodes to scroll the active chat window to that message turn.

## Installation

To load this extension locally in developer mode:

1. Clone this repository:
   ```bash
   git clone https://github.com/satyamkumar216/deepseek-chat-exporter.git
   ```
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable the "Developer mode" toggle in the top-right corner.
4. Click "Load unpacked" and select the extension folder directory.
5. Open DeepSeek Chat (chat.deepseek.com) to use the exporter toolbar on the right side of the screen.

## Usage

### Exporting Chat to PDF
1. Open a conversation thread on [DeepSeek Chat](https://chat.deepseek.com).
2. Click the **Export PDF** button on the floating toolbar attached to the right edge of your screen.
3. The extension will automatically sweep (scroll) through the conversation to trigger React's virtual list rendering, gathering all messages.
4. A new print preview window will open with the formatted chat logs.
5. In the print dialog, set the destination to **Save as PDF** and click **Save**. Make sure "Background graphics" is enabled in the print settings to preserve the transparent colors and code block themes.

### Navigating via the Mind Map
1. Click the **Mind Map** button on the floating toolbar.
2. A slide-out panel will open showing your conversation threads grouped as trees:
   - Follow-up questions that reference or reuse lines from previous questions/answers are displayed as indented branches.
   - Questions that start new topics remain at the root level.
3. Hover over nodes to see a summary of the AI's response to that turn.
4. Click any card inside the Mind Map to automatically scroll the main chat page directly to that message.
