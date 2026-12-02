local api = vim.api
local fixture, root = arg[1], arg[2]
local note = fixture .. "/notes/demo.typ"

local function wait(ms, what, condition)
  assert(vim.wait(ms, condition, 20), what)
end

local function row(fragment)
  for i, line in ipairs(api.nvim_buf_get_lines(0, 0, -1, false)) do
    if line:find(fragment, 1, true) then return i end
  end
  error("Missing fixture text: " .. fragment)
end

local function float_text()
  for _, win in ipairs(api.nvim_list_wins()) do
    if api.nvim_win_get_config(win).relative ~= "" then
      return table.concat(api.nvim_buf_get_lines(api.nvim_win_get_buf(win), 0, -1, false), "\n"), win
    end
  end
end

local function eval(command, expected)
  local _, previous = float_text()
  if previous then api.nvim_win_close(previous, true) end
  vim.cmd(command)
  wait(15000, "No evaluation float for " .. command, function()
    local text = float_text()
    return text and text:find(expected, 1, true)
  end)
  local _, win = float_text()
  local config = api.nvim_win_get_config(win)
  assert(config.border == "none" and config.style == "minimal", vim.inspect(config))
end

local function main()
  vim.cmd.edit(note)
  dofile(root .. "/nvim/init.lua")(fixture)
  local ocaml = package.loaded["ospero-lit.ocaml:" .. fixture]
  local buf = api.nvim_get_current_buf()
  wait(15000, "The OCaml projection did not become ready", function()
    local ready = false
    ocaml.targets(buf, { line = row("let sample") - 1, character = 2 }, function(err, targets)
      ready = not err and #targets == 1 and targets[1].name == "demo/main.ml"
    end)
    vim.wait(500, function() return ready end, 10)
    return ready
  end)

  api.nvim_win_set_cursor(0, { row("let first"), 0 })
  eval("Lit eval", "val first : int option = Some 1")
  eval(row("let sample") .. "Lit eval", "val sample : int list = [1; 2]")

  -- Unsaved edits reach the toplevel through the live projection.
  local pick = row("Some x")
  api.nvim_buf_set_lines(buf, pick - 1, pick, false, { "    | [x; _] -> Some (x * 10)" })
  api.nvim_win_set_cursor(0, { row("let first"), 0 })
  eval("Lit eval", "val first : int option = Some 10")

  vim.cmd.stopinsert()
  api.nvim_win_set_cursor(0, { row("Some (x * 10)"), 4 })
  vim.cmd("Lit repl")
  local repl
  wait(10000, "The REPL buffer did not open", function()
    repl = vim.fn.bufnr("lit-repl://demo/main.ml")
    return repl > 0 and vim.bo[repl].buftype == "terminal"
  end)
  local function shows(text)
    return table.concat(api.nvim_buf_get_lines(repl, 0, -1, false), "\n"):find(text, 1, true)
  end
  local loaded = vim.wait(30000, function() return shows("Some 10") end, 20)
  assert(loaded, table.concat(api.nvim_buf_get_lines(repl, 0, -1, false), "\n"))
  api.nvim_chan_send(vim.bo[repl].channel, "pick [7; 8];;\n")
  wait(15000, "The REPL did not evaluate input", function() return shows("Some 70") end)
end

local ok, error_message = xpcall(main, debug.traceback)
if not ok then
  vim.api.nvim_err_writeln(error_message)
  vim.cmd.cquit()
else
  vim.cmd.qa({ bang = true })
end
