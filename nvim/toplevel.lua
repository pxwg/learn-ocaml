-- OCaml toplevels over expanded Lit targets: an interactive session and one-shot evaluation.
local M = {}

-- ocamlfind may point at another OCaml's ld.conf; utop needs the opam switch's stub libraries.
local launch = [[
if command -v utop >/dev/null 2>&1; then
  export CAML_LD_LIBRARY_PATH="$(opam var lib)/stublibs${CAML_LD_LIBRARY_PATH:+:$CAML_LD_LIBRARY_PATH}"
  exec utop
fi
exec ocaml
]]

-- Printed between loading the target and evaluating the phrase, so the two outputs separate cleanly.
local marker = "\30ospero-lit\n"
local mark = 'let () = print_string "\\030ospero-lit\\n";;\n'

local function stage(target)
  local file = vim.fn.tempname() .. "/" .. target.name
  vim.fn.mkdir(vim.fs.dirname(file), "p")
  local fd, err = io.open(file, "wb")
  if not fd then return nil, err end
  fd:write(target.text)
  fd:close()
  return file
end

local function use(file)
  return ('#use "%s";;\n'):format((file:gsub('[\\"]', "\\%0")))
end

-- The first compile error or uncaught exception while loading the target, with its location.
local function load_failure(log)
  log = "\n" .. log
  local error_at = log:find("\nError:")
  if error_at then
    local start = 1
    for at in log:sub(1, error_at):gmatch("()\nFile ") do start = at end
    return vim.trim(log:sub(start, log:find("\n\n", error_at) or -1))
  end
  return log:match("\n(Exception:[^\n]*)")
end

-- utop discards typeahead when it takes over the terminal, so wait for its first prompt.
local function on_prompt(buf, send)
  local timer, waited, done = vim.uv.new_timer(), 0, false
  timer:start(50, 50, vim.schedule_wrap(function()
    if done then return end
    waited = waited + 50
    local valid = vim.api.nvim_buf_is_valid(buf)
    local ready = valid and vim.iter(vim.api.nvim_buf_get_lines(buf, 0, -1, false)):any(function(line)
      return line:match("^utop #") or line:match("^# ")
    end)
    if ready or not valid or waited >= 30000 then
      done = true
      timer:close()
      if ready then send() end
    end
  end))
end

function M.new(root)
  local session

  local function repl(target)
    local file, err = stage(target)
    if not file then return vim.notify(err, vim.log.levels.ERROR) end
    local old = session
    local win = old and vim.api.nvim_buf_is_valid(old.buf) and vim.fn.bufwinid(old.buf) or -1
    if win == -1 then
      vim.cmd("botright vsplit")
      win = vim.api.nvim_get_current_win()
    end
    local buf = vim.api.nvim_create_buf(false, true)
    vim.api.nvim_win_set_buf(win, buf)
    vim.api.nvim_set_current_win(win)
    local job = vim.fn.jobstart({ "opam", "exec", "--", "sh", "-c", launch }, { term = true, cwd = root })
    if job <= 0 then return vim.notify("无法启动 OCaml REPL", vim.log.levels.ERROR) end
    if old and vim.api.nvim_buf_is_valid(old.buf) then vim.api.nvim_buf_delete(old.buf, { force = true }) end
    pcall(vim.api.nvim_buf_set_name, buf, "lit-repl://" .. target.name)
    on_prompt(buf, function() vim.api.nvim_chan_send(job, use(file)) end)
    session = { buf = buf, job = job }
    vim.cmd.startinsert()
  end

  -- Calls done(lines) with this phrase's toplevel output, or reports why the target could not load.
  local function eval(target, code, done)
    local file, err = stage(target)
    if not file then return vim.notify(err, vim.log.levels.ERROR) end
    local input = use(file) .. mark .. code .. "\n;;\n"
    vim.system({ "opam", "exec", "--", "ocaml", "-noinit", "-noprompt", "-nopromptcont", "-color=never" },
      { cwd = root, stdin = input, text = true, timeout = 10000 }, vim.schedule_wrap(function(result)
        local out = result.stdout or ""
        local at = out:find(marker, 1, true)
        local before, after = at and out:sub(1, at - 1), at and out:sub(at + #marker)
        if result.code == 124 then
          return vim.notify("求值超过 10 秒，已停止", vim.log.levels.ERROR)
        end
        local failure = before and load_failure(before)
          or not before and vim.trim(out .. (result.stderr or ""))
        if failure then
          return vim.notify(("载入 %s 失败\n%s"):format(target.name, failure), vim.log.levels.ERROR)
        end
        after = after:gsub("%s+$", "")
        if after == "" then return vim.notify("求值完成，没有输出") end
        done(vim.split(after, "\n", { plain = true }))
      end))
  end

  return { repl = repl, eval = eval }
end

return M
