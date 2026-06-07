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
