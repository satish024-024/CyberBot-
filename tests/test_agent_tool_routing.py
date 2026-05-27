from nanobot.agent.loop import AgentLoop


def test_simple_chat_does_not_need_tools() -> None:
    assert AgentLoop._message_likely_needs_tools("hi") is False
    assert AgentLoop._message_likely_needs_tools("Reply exactly: OK") is False


def test_pc_control_and_fresh_data_need_tools() -> None:
    assert AgentLoop._message_likely_needs_tools("open calculator") is True
    assert AgentLoop._message_likely_needs_tools("Use the windows-control skill. Resolve calculator") is True
    assert AgentLoop._message_likely_needs_tools("create a python script") is True
    assert AgentLoop._message_likely_needs_tools("find latest AI news today") is True
