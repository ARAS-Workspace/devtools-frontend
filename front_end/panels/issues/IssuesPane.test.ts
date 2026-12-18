// Copyright 2025 The Chromium Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

import {assert} from 'chai';
import sinon from 'sinon';

import * as SDK from '../../core/sdk/sdk.js';
import * as Bindings from '../../models/bindings/bindings.js';
import * as IssuesManager from '../../models/issues_manager/issues_manager.js';
import {renderElementIntoDOM} from '../../testing/DOMHelpers.js';
import {describeWithEnvironment} from '../../testing/EnvironmentHelpers.js';
import {StubIssue} from '../../testing/StubIssue.js';
import {TestUniverse} from '../../testing/TestUniverse.js';

import * as Issues from './issues.js';

describeWithEnvironment('IssuesPane', () => {
  let universe: TestUniverse;

  beforeEach(() => {
    universe = new TestUniverse();
    sinon.stub(Bindings.DebuggerWorkspaceBinding.DebuggerWorkspaceBinding, 'instance')
        .returns(universe.debuggerWorkspaceBinding);
    sinon.stub(Bindings.CSSWorkspaceBinding.CSSWorkspaceBinding, 'instance').returns(universe.cssWorkspaceBinding);
    sinon.stub(IssuesManager.IssuesManager.IssuesManager, 'instance').returns(universe.issuesManager);
  });

  it('shows placeholder if only non-relevant issues have appeared', async () => {
    sinon.stub(universe.issuesManager, 'numberOfAllStoredIssues').returns(10);
    const issuesPane = new Issues.IssuesPane.IssuesPane();
    await issuesPane.updateComplete;
    assert.exists(issuesPane.contentElement.querySelector('.empty-state'));
    assert.deepEqual(
        issuesPane.contentElement.querySelector('.empty-state-header')?.textContent,
        'Only third-party cookie issues detected');
    assert.deepEqual(
        issuesPane.contentElement.querySelector('.empty-state-description > span')?.textContent,
        'On this page you can find warnings from the browser.');
  });

  it('shows placeholder', async () => {
    const issuesPane = new Issues.IssuesPane.IssuesPane();
    await issuesPane.updateComplete;
    assert.exists(issuesPane.contentElement.querySelector('.empty-state'));
    assert.deepEqual(issuesPane.contentElement.querySelector('.empty-state-header')?.textContent, 'No issues detected');
    assert.deepEqual(
        issuesPane.contentElement.querySelector('.empty-state-description > span')?.textContent,
        'On this page you can find warnings from the browser.');
  });

  it('recovers and renders subsequent issues when an issue throws during view creation', async () => {
    const target = universe.createTarget();
    universe.targetManager.setScopeTarget(target);
    const issuesModel = target.model(SDK.IssuesModel.IssuesModel);
    assert.exists(issuesModel);

    // M153: StubIssue.getDescription() is typed with only `file` and `links`.
    const issuesManager = IssuesManager.IssuesManager.IssuesManager.instance();
    const issuesPane = new Issues.IssuesPane.IssuesPane();
    renderElementIntoDOM(issuesPane);
    await issuesPane.updateComplete;

    const consoleErrorStub = sinon.stub(console, 'error');
    const originalAppend = issuesPane.appendIssueViewToParent.bind(issuesPane);
    sinon.stub(issuesPane, 'appendIssueViewToParent').callsFake((issueView, parent) => {
      originalAppend(issueView, parent);
      if (issueView.getIssueTitle() === 'Deprecated feature used') {
        throw new Error('Simulated rendering error during issue attachment');
      }
    });

    const invalidMarkdownIssue = new StubIssue('InvalidMarkdownIssue', [], []);
    sinon.stub(invalidMarkdownIssue, 'getDescription').returns({
      file: 'deprecation.md',
      substitutions: new Map(),
      links: [],
    } as unknown as ReturnType<StubIssue['getDescription']>);

    const badIssue = new StubIssue('BadIssue', [], []);
    sinon.stub(badIssue, 'getDescription').returns({
      file: 'deprecation.md',
      title: 'Deprecated feature used',
      substitutions: new Map([
        ['PLACEHOLDER_message', 'Some deprecation message'],
      ]),
      links: [],
    } as unknown as ReturnType<StubIssue['getDescription']>);

    const goodIssue = new StubIssue('GoodIssue', [], []);
    sinon.stub(goodIssue, 'getDescription').returns({
      file: 'permissionElementInvalidType.md',
      substitutions: new Map([
        ['PLACEHOLDER_Type', 'invalid-type'],
      ]),
      links: [],
    } as unknown as ReturnType<StubIssue['getDescription']>);

    issuesManager.addIssue(issuesModel, invalidMarkdownIssue);
    issuesManager.addIssue(issuesModel, badIssue);
    issuesManager.addIssue(issuesModel, goodIssue);
    await issuesPane.updateComplete;

    const textContent = issuesPane.contentElement.textContent ?? '';
    const shadowText = Array.from(issuesPane.contentElement.querySelectorAll('*'))
                           .map(el => el.shadowRoot?.textContent ?? '')
                           .join(' ');

    sinon.assert.calledTwice(consoleErrorStub);
    assert.include(textContent + shadowText, 'Invalid type attribute');
    assert.notInclude(textContent + shadowText, 'Deprecated feature used');
  });
});
