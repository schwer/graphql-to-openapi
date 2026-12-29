import { readFileSync } from 'fs';
import path from 'path';
import { graphqlToOpenApi } from '../../index.js';
import assert from 'assert';
import { stringify } from 'yaml';
import { describe, it } from 'vitest';

describe('inlineFragment', function () {
  it('should produce a valid openapi spec', function () {
    const schema = readFileSync(
      path.join(__dirname, 'inlineFragmentSchema.graphql')
    ).toString();
    const inputQueryFilename = path.join(__dirname, 'inlineFragment.graphql');
    const query = readFileSync(inputQueryFilename).toString();
    const expectedOutputYaml = readFileSync(
      path.join(__dirname, 'inlineFragment.yaml')
    ).toString();
    const output = graphqlToOpenApi({
      schema,
      query,
    });
    const actualOutput = output.openApiSchema;
    const actualOutputYaml = stringify(
      JSON.parse(JSON.stringify(actualOutput)),
      {
        sortMapEntries: true,
      }
    );
    assert.ok(!!actualOutputYaml);
    assert.equal(actualOutputYaml, expectedOutputYaml);
  });

  it('should support out-of-order fragment definitions', function () {
    const schema = readFileSync(
      path.join(__dirname, 'inlineFragmentSchema.graphql')
    ).toString();
    const expectedOutputYaml = readFileSync(
      path.join(__dirname, 'inlineFragment.yaml')
    ).toString();
    const query = `
      query myQuery {
        someComplexObject {
          ... topLevelFragment
        }
      }

      fragment topLevelFragment on TopLevelObject {
        simpleObjectWithNulls {
          ... objectFragment
        }
        arrayOfSimpleObjectsWithNulls {
          ... arrayFragment
        }
        unionField {
          ... unionFragment
        }
      }

      fragment objectFragment on SimpleObjectWithNulls {
        str0: str0
        int
      }

      fragment unionFragment on UnionType {
        ... on SimpleObjectWithNulls {
          str: str0
        }
        ... on SimpleObjectWithNonNulls {
          str1: str1
        }
        ... on NestedObjectType {
          simpleObjectWithNonNulls {
            str: str1
          }
        }
      }

      fragment arrayFragment on AnotherSimpleObjectWithNulls {
        str3
      }
    `;
    const output = graphqlToOpenApi({ schema, query });
    assert.equal(output.queryErrors, undefined);
    const actualOutputYaml = stringify(
      JSON.parse(JSON.stringify(output.openApiSchema)),
      { sortMapEntries: true }
    );
    assert.equal(actualOutputYaml, expectedOutputYaml);
  });

  it('should produce identical output regardless of nested fragment dependency order', function () {
    const schema = readFileSync(
      path.join(__dirname, 'inlineFragmentSchema.graphql')
    ).toString();
    const op = `
      query nestedOrder {
        someComplexObject {
          ... outerFrag
        }
      }
    `;
    const outerFrag = `
      fragment outerFrag on TopLevelObject {
        simpleObjectWithNulls {
          ... innerFrag
        }
      }
    `;
    const innerFrag = `
      fragment innerFrag on SimpleObjectWithNulls {
        str0
        int
      }
    `;
    const outerFirst = graphqlToOpenApi({
      schema,
      query: `${op}\n${outerFrag}\n${innerFrag}`,
    });
    const innerFirst = graphqlToOpenApi({
      schema,
      query: `${op}\n${innerFrag}\n${outerFrag}`,
    });
    assert.equal(outerFirst.queryErrors, undefined);
    assert.equal(innerFirst.queryErrors, undefined);
    assert.deepEqual(outerFirst.openApiSchema, innerFirst.openApiSchema);
  });

  it('should preserve sibling fields and multiple out-of-order fragment spreads without cross-site mutation', function () {
    const schema = readFileSync(
      path.join(__dirname, 'inlineFragmentSchema.graphql')
    ).toString();
    const query = `
      query siblingAndReuse {
        first: someComplexObject {
          unusedString
          ... objPart
          ... arrPart
          simpleObjectWithNonNulls {
            str1
          }
        }
        second: someComplexObject {
          ... objPart
          nestedObject {
            simpleObjectWithNonNulls {
              int
            }
          }
        }
      }

      fragment objPart on TopLevelObject {
        simpleObjectWithNulls {
          str0
        }
      }

      fragment arrPart on TopLevelObject {
        arrayOfSimpleObjectsWithNulls {
          str3
        }
      }
    `;
    const output = graphqlToOpenApi({ schema, query });
    assert.equal(output.queryErrors, undefined);
    const props =
      output.openApiSchema.paths['/siblingAndReuse'].get.responses['200']
        .content['application/json'].schema.properties;
    assert.deepEqual(Object.keys(props.first.properties).sort(), [
      'arrayOfSimpleObjectsWithNulls',
      'simpleObjectWithNonNulls',
      'simpleObjectWithNulls',
      'unusedString',
    ]);
    assert.deepEqual(Object.keys(props.second.properties).sort(), [
      'nestedObject',
      'simpleObjectWithNulls',
    ]);
  });
});
