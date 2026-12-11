---
title: "Navidrome Playlist MCP"
summary: "An MCP server that lets an AI assistant create and extend playlists in a Navidrome music library, with a preview before every change."
image: "/showcase/navidrome-playlist-mcp.png"
tags: ["TypeScript", "MCP", "Node.js", "SQLite", "Navidrome"]
link: "https://github.com/xandreiAThome/navidrome-playlist-mcp"
order: 4
---

An MCP server that lets an AI assistant create and extend playlists in a Navidrome music library. You connect it to an MCP client, such as Claude Code, Cursor or VS Code, and then ask for what you want: "Make a private playlist with these songs" or "Add this song list to my Road Trip playlist."

The assistant matches each song to the library and flags uncertain matches. You review the matches and **preview the result before anything changes** in Navidrome. Existing playlists keep their name, visibility and track order. Drafts and history stay in a local SQLite database, and recovery tools resolve a write whose outcome is uncertain.

With an optional AudioMuse-AI instance, the assistant also finds songs similar to a reference track, or songs that match a description, and adds them to a playlist.

